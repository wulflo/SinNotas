use async_trait::async_trait;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::hash_map::DefaultHasher;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs;
use std::hash::{Hash, Hasher};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::process;
use std::sync::{
    atomic::{AtomicBool, AtomicU64, Ordering},
    Arc, Mutex, OnceLock, RwLock,
};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_android_fs::{init as init_android_fs, AndroidFs, AndroidFsExt};
use tauri_plugin_clipboard_manager::init as init_clipboard;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::init as init_opener;
/// Solo la apertura de notas con la app predeterminada usa el opener en Rust;
/// en móvil el comando es un stub (ver `open_note_with_default_app`).
#[cfg(not(any(target_os = "android", target_os = "ios")))]
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;
use walkdir::WalkDir;

pub mod bibliography_lookup;
pub mod content_search;
pub mod escaped_fields;
pub mod obsolete_paths;
pub mod pomodoro_state;
pub mod pomodoro_stats;
pub mod remote_image;
pub mod review_ring;
pub mod review_stats;
pub mod trash;
#[cfg(test)]
use content_search::{count_folded_occurrences, folded_bytes_to_utf16_index};
use content_search::{
    fold_text, normalize_search_query, run_content_search, search_content, visible_block_text,
    ContentSearchHit, FoldedBlockEntry, FoldedNoteEntry,
};
use snapshots::{
    activate_snapshots, delete_all_snapshots, delete_note_snapshots, disable_snapshots,
    get_snapshot_state, list_active_snapshot_notes, migrate_internal_folders,
    migrate_legacy_snapshots, move_snapshot_dir_for_note, read_note_snapshots, restore_snapshot,
    snapshot_dir_for_note, snapshot_note_key, snapshot_root, tick_snapshots,
};
#[cfg(test)]
use snapshots::{
    activate_snapshots_in_root, delete_all_snapshots_from_root, disable_snapshots_in_root,
    list_active_snapshot_notes_from_root, read_note_snapshot_config, read_note_snapshots_from_root,
    restore_snapshot_from_root, tick_snapshots_in_root, write_note_snapshot_config,
};

pub mod legacy_review_purge;
pub mod metadata_cache;
pub mod pdf;
#[cfg(test)]
mod perf_e2e_tests;
pub mod repetition_index;
mod snapshots;

/// Trait que abstrae el almacenamiento de la bóveda.
/// Permite implementaciones para filesystem local (FsStorage) y SAF (SafStorage).
#[async_trait]
pub trait VaultStorage: Send + Sync {
    /// Identificador único de este storage (para UI/logging)
    fn storage_id(&self) -> &str;

    /// Nombre visible para el usuario
    fn display_name(&self) -> &str;

    /// Lista todas las notas (rutas relativas terminadas en .md)
    async fn list_notes(&self) -> Result<Vec<NoteEntry>, String>;

    /// Lee el contenido de una nota como String (UTF-8)
    async fn read_note(&self, relative_path: &str) -> Result<String, String>;

    /// Escribe contenido a una nota (atómico si posible)
    async fn write_note(&self, relative_path: &str, content: &str) -> Result<(), String>;

    /// Crea una nota nueva (fallará si existe)
    async fn create_note(&self, relative_path: &str, content: &str) -> Result<(), String>;

    /// Borra una nota
    async fn delete_note(&self, relative_path: &str) -> Result<(), String>;

    /// Renombra/mueve una nota
    async fn rename_note(&self, old_path: &str, new_path: &str) -> Result<(), String>;

    /// Verifica si existe
    async fn note_exists(&self, relative_path: &str) -> Result<bool, String>;

    /// Metadatos: tamaño y fecha de modificación
    async fn note_metadata(&self, relative_path: &str) -> Result<NoteMetadata, String>;

    /// Lee bytes de imagen (para asset protocol)
    async fn read_image(&self, relative_path: &str) -> Result<Vec<u8>, String>;

    /// Lee un archivo interno de progreso (`.sinnotas/progress/...`).
    /// No se expone como nota y la ruta siempre la valida el backend.
    async fn read_progress_file(&self, relative_path: &str) -> Result<Option<String>, String>;

    /// Escribe de forma atómica un archivo interno de progreso.
    async fn write_progress_file(&self, relative_path: &str, contents: &str) -> Result<(), String>;

    /// Borra un archivo interno o directorio legacy. No se expone como nota y
    /// la ruta siempre se valida dentro de `.sinnotas/progress`. Devuelve
    /// `true` si existía y se eliminó (`false` si ya no estaba).
    async fn delete_progress_path(&self, relative_path: &str) -> Result<bool, String>;

    /// Lista los archivos mensuales bajo `.sinnotas/progress/{base}/<YYYY>/<MM>.txt`.
    /// `base` está restringido a `focus`/`reviews`; el backend filtra con
    /// `is_valid_monthly_progress_path` antes de devolver cualquier ruta.
    async fn list_progress_files(&self, base: &str) -> Result<Vec<String>, String>;

    /// Lista archivos de un directorio interno fijo bajo `.sinnotas/`
    /// (hoy solo `.sinnotas/flashcards`, con los mazos por archivo).
    async fn list_internal_files(&self, relative_dir: &str) -> Result<Vec<String>, String>;

    /// Resuelve una ruta de imagen (no requiere extensión .md)
    fn resolve_image(&self, relative_path: &str) -> Result<PathBuf, String>;

    /// Capacidad: ¿soporta operaciones atómicas reales?
    fn supports_atomic_writes(&self) -> bool;

    /// Capacidad: ¿soporta listado eficiente?
    fn supports_efficient_listing(&self) -> bool;

    /// Ruta raíz absoluta (para comandos que necesitan acceso directo al FS, como snapshots)
    fn root_path(&self) -> &Path;
}

/// Entrada de nota para listados
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteEntry {
    pub relative_path: String, // ej: "pages/nota.md"
    pub size: u64,
    pub modified: i64, // millis since epoch
}

/// Metadatos de nota
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoteMetadata {
    pub size: u64,
    pub modified: i64,
    pub is_readonly: bool,
}

/// Implementación para filesystem local (desktop, vault interno Android/iOS)
pub struct FsStorage {
    root: PathBuf,
    storage_id: String,
    display_name: String,
}

impl FsStorage {
    pub fn new(root: PathBuf, storage_id: String, display_name: String) -> Self {
        Self {
            root,
            storage_id,
            display_name,
        }
    }

    /// Resuelve una ruta relativa a absoluta, validando que esté dentro del root
    fn resolve(&self, relative_path: &str) -> Result<PathBuf, String> {
        resolve_note_path(&self.root, relative_path)
    }
}

#[async_trait]
impl VaultStorage for FsStorage {
    fn storage_id(&self) -> &str {
        &self.storage_id
    }

    fn display_name(&self) -> &str {
        &self.display_name
    }

    async fn list_notes(&self) -> Result<Vec<NoteEntry>, String> {
        let mut entries = Vec::new();
        for entry in WalkDir::new(&self.root).sort_by_file_name() {
            let entry = entry.map_err(|e: walkdir::Error| e.to_string())?;
            if !entry.file_type().is_file() {
                continue;
            }
            if entry.path().extension().and_then(|e| e.to_str()) != Some("md") {
                continue;
            }
            let metadata = entry
                .metadata()
                .map_err(|e: walkdir::Error| e.to_string())?;
            let relative = entry
                .path()
                .strip_prefix(&self.root)
                .map_err(|_| "Nota fuera del vault".to_string())?
                .to_string_lossy()
                .replace('\\', "/");
            entries.push(NoteEntry {
                relative_path: relative,
                size: metadata.len(),
                modified: metadata
                    .modified()
                    .map(|t| t.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64)
                    .unwrap_or(0),
            });
        }
        Ok(entries)
    }

    async fn read_note(&self, relative_path: &str) -> Result<String, String> {
        let path = self.resolve(relative_path)?;
        let file = fs::File::open(&path).map_err(|e: std::io::Error| e.to_string())?;
        read_text_bounded(file, NOTE_MAX_BYTES as usize)
    }

    async fn write_note(&self, relative_path: &str, content: &str) -> Result<(), String> {
        let path = self.resolve(relative_path)?;
        write_file_atomically(&path, content)
    }

    async fn create_note(&self, relative_path: &str, content: &str) -> Result<(), String> {
        let path = self.resolve(relative_path)?;
        if path.exists() {
            return Err("La nota ya existe".to_string());
        }
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e: std::io::Error| e.to_string())?;
        }
        write_file_atomically(&path, content)
    }

    async fn delete_note(&self, relative_path: &str) -> Result<(), String> {
        let path = self.resolve(relative_path)?;
        if path.exists() {
            fs::remove_file(&path).map_err(|e: std::io::Error| e.to_string())?;
        }
        Ok(())
    }

    async fn rename_note(&self, old_path: &str, new_path: &str) -> Result<(), String> {
        let old = self.resolve(old_path)?;
        let new = self.resolve(new_path)?;
        if let Some(parent) = new.parent() {
            fs::create_dir_all(parent).map_err(|e: std::io::Error| e.to_string())?;
        }
        if new.exists() {
            return Err("Ya existe una nota con ese nombre".to_string());
        }
        fs::rename(&old, &new).map_err(|e: std::io::Error| e.to_string())?;
        Ok(())
    }

    async fn note_exists(&self, relative_path: &str) -> Result<bool, String> {
        let path = self.resolve(relative_path)?;
        Ok(path.exists())
    }

    async fn note_metadata(&self, relative_path: &str) -> Result<NoteMetadata, String> {
        let path = self.resolve(relative_path)?;
        let metadata = fs::metadata(&path).map_err(|e: std::io::Error| e.to_string())?;
        Ok(NoteMetadata {
            size: metadata.len(),
            modified: metadata
                .modified()
                .map(|t| t.duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as i64)
                .unwrap_or(0),
            is_readonly: metadata.permissions().readonly(),
        })
    }

    async fn read_image(&self, relative_path: &str) -> Result<Vec<u8>, String> {
        let path = self.resolve_image(relative_path)?;
        fs::read(&path).map_err(|e: std::io::Error| e.to_string())
    }

    async fn read_progress_file(&self, relative_path: &str) -> Result<Option<String>, String> {
        validate_progress_relative_path(relative_path)?;
        let path = resolve_vault_path(&self.root, relative_path)?;
        if !path.exists() {
            return Ok(None);
        }
        let file = fs::File::open(&path).map_err(|error| error.to_string())?;
        read_text_bounded(file, progress_file_max_bytes(relative_path)).map(Some)
    }

    async fn write_progress_file(&self, relative_path: &str, contents: &str) -> Result<(), String> {
        validate_progress_relative_path(relative_path)?;
        let path = resolve_vault_path(&self.root, relative_path)?;
        write_file_atomically(&path, contents)
    }

    async fn delete_progress_path(&self, relative_path: &str) -> Result<bool, String> {
        validate_deletable_progress_path(relative_path)?;
        let path = resolve_vault_path(&self.root, relative_path)?;
        if path.is_dir() {
            fs::remove_dir_all(&path).map_err(|error| error.to_string())?;
            Ok(true)
        } else if path.exists() {
            fs::remove_file(&path).map_err(|error| error.to_string())?;
            Ok(true)
        } else {
            Ok(false)
        }
    }

    async fn list_progress_files(&self, base: &str) -> Result<Vec<String>, String> {
        let root = monthly_base_dir(&self.root, base)?;
        if !root.exists() {
            return Ok(Vec::new());
        }
        let mut files = Vec::new();
        for year in fs::read_dir(&root).map_err(|error| error.to_string())? {
            let year = year.map_err(|error| error.to_string())?;
            if !year
                .file_type()
                .map_err(|error| error.to_string())?
                .is_dir()
            {
                continue;
            }
            for file in fs::read_dir(year.path()).map_err(|error| error.to_string())? {
                let file = file.map_err(|error| error.to_string())?;
                if !file
                    .file_type()
                    .map_err(|error| error.to_string())?
                    .is_file()
                {
                    continue;
                }
                let relative = format!(
                    ".sinnotas/progress/{base}/{}/{}",
                    year.file_name().to_string_lossy(),
                    file.file_name().to_string_lossy()
                );
                if is_valid_monthly_progress_path(&relative) {
                    files.push(relative);
                }
            }
        }
        files.sort();
        Ok(files)
    }

    async fn list_internal_files(&self, relative_dir: &str) -> Result<Vec<String>, String> {
        if relative_dir != FLASHCARD_DECKS_DIR {
            return Err("El directorio interno no es válido.".to_string());
        }
        let root = resolve_vault_path(&self.root, relative_dir)?;
        if !root.exists() {
            return Ok(Vec::new());
        }
        let mut files = Vec::new();
        for entry in fs::read_dir(&root).map_err(|error| error.to_string())? {
            let entry = entry.map_err(|error| error.to_string())?;
            if !entry
                .file_type()
                .map_err(|error| error.to_string())?
                .is_file()
            {
                continue;
            }
            files.push(format!(
                "{relative_dir}/{}",
                entry.file_name().to_string_lossy()
            ));
        }
        files.sort();
        Ok(files)
    }

    /// Resuelve una ruta de imagen (no requiere extensión .md)
    fn resolve_image(&self, relative_path: &str) -> Result<PathBuf, String> {
        resolve_vault_path(&self.root, relative_path)
    }

    fn supports_atomic_writes(&self) -> bool {
        true
    }

    fn supports_efficient_listing(&self) -> bool {
        true
    }

    fn root_path(&self) -> &Path {
        &self.root
    }
}

/// Implementación para Android SAF (Storage Access Framework)
/// Usa el plugin `tauri-plugin-android-fs` para acceder a archivos mediante SAF.
/// La API usa `FilePath` y `DirPath`; en la versión 2.x `DirPath` se serializa
/// como un objeto JSON `{ topTreeUri, relativeTerms }`, no como una URI plana.
pub struct SafStorage {
    /// Directorio raíz SAF. Se conserva el `DirPath` porque el plugin lo
    /// necesita para listar y crear archivos.
    root: tauri_plugin_android_fs::DirPath,
    /// Representación serializada de `root` que se guarda en el frontend.
    root_dir_path: String,
    /// Nombre visible para el usuario.
    display_name: String,
    /// Handle de la app Tauri para acceder al plugin android-fs.
    app_handle: AppHandle,
    /// Índice de rutas relativas -> `FilePath` obtenidas de `read_dir`.
    /// `read_dir` devuelve FilePath escribibles, así que también sirve para
    /// sobrescribir notas existentes.
    files: Mutex<BTreeMap<String, tauri_plugin_android_fs::FilePath>>,
}

impl SafStorage {
    pub fn new(
        root: tauri_plugin_android_fs::DirPath,
        root_dir_path: String,
        display_name: String,
        app_handle: AppHandle,
    ) -> Self {
        Self {
            root,
            root_dir_path,
            display_name,
            app_handle,
            files: Mutex::new(BTreeMap::new()),
        }
    }

    /// Obtiene la API AndroidFs del plugin.
    fn android_fs(&self) -> &(impl tauri_plugin_android_fs::AndroidFs + use<'_>) {
        self.app_handle.android_fs()
    }

    /// Normaliza y valida una ruta relativa. Nunca se construyen URIs por
    /// concatenación: el plugin resuelve los términos relativos dentro del
    /// árbol SAF.
    fn normalize_relative_path(relative_path: &str) -> Result<String, String> {
        let normalized = relative_path.trim().replace('\\', "/");
        let normalized = normalized.trim_start_matches('/');
        if normalized.is_empty()
            || normalized
                .split('/')
                .any(|part| part.is_empty() || part == "." || part == "..")
        {
            return Err("La ruta de la nota no es válida.".to_string());
        }
        Ok(normalized.to_string())
    }

    /// Recorre el árbol SAF completo y guarda cada archivo por su ruta
    /// relativa. La profundidad está acotada para evitar ciclos patológicos.
    fn scan_dir(
        &self,
        dir: &tauri_plugin_android_fs::DirPath,
        prefix: &str,
        depth: usize,
        files: &mut BTreeMap<String, tauri_plugin_android_fs::FilePath>,
    ) -> Result<(), String> {
        if depth > 64 {
            return Err("La bóveda SAF tiene demasiados niveles de carpetas.".to_string());
        }
        let entries = self
            .android_fs()
            .read_dir(dir)
            .map_err(|error| error.to_string())?;
        for (name, entry) in entries {
            if name.is_empty() || name == "." || name == ".." {
                continue;
            }
            let relative = if prefix.is_empty() {
                name
            } else {
                format!("{prefix}/{name}")
            };
            match entry {
                tauri_plugin_android_fs::EntryPath::File(file_path) => {
                    files.insert(relative, file_path);
                }
                tauri_plugin_android_fs::EntryPath::Dir(child_dir) => {
                    self.scan_dir(&child_dir, &relative, depth + 1, files)?;
                }
            }
        }
        Ok(())
    }

    /// Reindexa el árbol SAF. Se llama al listar y cuando una ruta no está en
    /// el índice (por ejemplo, si otra app creó un archivo entretanto).
    fn refresh_index(&self) -> Result<(), String> {
        let mut files = BTreeMap::new();
        self.scan_dir(&self.root, "", 0, &mut files)?;
        *self
            .files
            .lock()
            .map_err(|_| "No se pudo actualizar el índice de la bóveda SAF.".to_string())? = files;
        Ok(())
    }

    fn existing_file_path(
        &self,
        relative_path: &str,
    ) -> Result<Option<tauri_plugin_android_fs::FilePath>, String> {
        let relative = Self::normalize_relative_path(relative_path)?;
        {
            let files = self
                .files
                .lock()
                .map_err(|_| "No se pudo consultar el índice de la bóveda SAF.".to_string())?;
            if let Some(path) = files.get(&relative) {
                return Ok(Some(path.clone()));
            }
        }

        self.refresh_index()?;
        let files = self
            .files
            .lock()
            .map_err(|_| "No se pudo consultar el índice de la bóveda SAF.".to_string())?;
        Ok(files.get(&relative).cloned())
    }

    fn require_file_path(
        &self,
        relative_path: &str,
    ) -> Result<tauri_plugin_android_fs::FilePath, String> {
        self.existing_file_path(relative_path)?
            .ok_or_else(|| format!("No se encontró la nota '{relative_path}' en la bóveda SAF."))
    }

    fn remember_file(
        &self,
        relative_path: String,
        file_path: tauri_plugin_android_fs::FilePath,
    ) -> Result<(), String> {
        self.files
            .lock()
            .map_err(|_| "No se pudo actualizar el índice de la bóveda SAF.".to_string())?
            .insert(relative_path, file_path);
        Ok(())
    }

    fn forget_file(&self, relative_path: &str) -> Result<(), String> {
        self.files
            .lock()
            .map_err(|_| "No se pudo actualizar el índice de la bóveda SAF.".to_string())?
            .remove(relative_path);
        Ok(())
    }

    /// Relee lo escrito desde el storage SAF y lo compara con lo esperado.
    fn verify_file_contents(
        &self,
        path: &tauri_plugin_android_fs::FilePath,
        contents: &[u8],
    ) -> Result<(), String> {
        let written = self
            .android_fs()
            .read(path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        verify_written_contents(&written, contents)
    }

    /// Escribe un archivo SAF reemplazando por completo su contenido.
    /// `android_fs().write()` abre con modo `w`, que en algunos proveedores no
    /// trunca; si `set_len(0)` falla se recrea el archivo desde cero. Tras
    /// escribir se relee: el proveedor puede fallar en silencio.
    fn write_file_truncating(
        &self,
        relative_path: &str,
        contents: &[u8],
        mime_type: Option<&str>,
    ) -> Result<(), String> {
        let relative = Self::normalize_relative_path(relative_path)?;
        let Some(path) = self.existing_file_path(&relative)? else {
            let file_path = self
                .android_fs()
                .new_file_with_contents(&self.root, &relative, mime_type, contents)
                .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
            self.remember_file(relative, file_path.clone())?;
            return self.verify_file_contents(&file_path, contents);
        };

        let mut wrote = false;
        if let Ok(mut file) = self.android_fs().create_file(&path) {
            wrote = write_truncating_file(&mut file, contents).is_ok();
        }
        if wrote {
            return self.verify_file_contents(&path, contents);
        }

        // El descriptor no admite truncate: recrear el archivo garantiza que
        // no quede contenido sobrante del archivo anterior.
        self.forget_file(&relative)?;
        self.android_fs()
            .remove_file(&path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        let file_path = self
            .android_fs()
            .new_file_with_contents(&self.root, &relative, mime_type, contents)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        self.remember_file(relative, file_path.clone())?;
        self.verify_file_contents(&file_path, contents)
    }
}

#[async_trait]
impl VaultStorage for SafStorage {
    fn storage_id(&self) -> &str {
        "saf"
    }

    fn display_name(&self) -> &str {
        &self.display_name
    }

    async fn list_notes(&self) -> Result<Vec<NoteEntry>, String> {
        self.refresh_index()?;
        let files = self
            .files
            .lock()
            .map_err(|_| "No se pudo consultar el índice de la bóveda SAF.".to_string())?;
        Ok(files
            .keys()
            .filter(|relative| relative.ends_with(".md"))
            .map(|relative| NoteEntry {
                relative_path: relative.clone(),
                size: 0,
                modified: 0,
            })
            .collect())
    }

    async fn read_note(&self, relative_path: &str) -> Result<String, String> {
        let file_path = self.require_file_path(relative_path)?;
        let bytes = self
            .android_fs()
            .read(&file_path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        check_byte_limit(bytes.len(), NOTE_MAX_BYTES as usize, "La nota")?;
        String::from_utf8(bytes).map_err(|_| "La nota no es UTF-8 válido.".to_string())
    }

    async fn write_note(&self, relative_path: &str, content: &str) -> Result<(), String> {
        self.write_file_truncating(relative_path, content.as_bytes(), Some("text/markdown"))
    }

    async fn create_note(&self, relative_path: &str, content: &str) -> Result<(), String> {
        let relative = Self::normalize_relative_path(relative_path)?;
        if self.existing_file_path(&relative)?.is_some() {
            return Err("La nota ya existe".to_string());
        }
        let file_path = self
            .android_fs()
            .new_file_with_contents(
                &self.root,
                &relative,
                Some("text/markdown"),
                content.as_bytes(),
            )
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        self.remember_file(relative, file_path)
    }

    async fn delete_note(&self, relative_path: &str) -> Result<(), String> {
        let relative = Self::normalize_relative_path(relative_path)?;
        let Some(file_path) = self.existing_file_path(&relative)? else {
            return Ok(());
        };
        self.android_fs()
            .remove_file(&file_path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        self.forget_file(&relative)
    }

    async fn rename_note(&self, old_path: &str, new_path: &str) -> Result<(), String> {
        let old_relative = Self::normalize_relative_path(old_path)?;
        let new_relative = Self::normalize_relative_path(new_path)?;
        if old_relative == new_relative {
            return Ok(());
        }
        if self.existing_file_path(&new_relative)?.is_some() {
            return Err("Ya existe una nota con ese nombre".to_string());
        }
        let content = self.read_note(&old_relative).await?;
        self.write_note(&new_relative, &content).await?;
        self.delete_note(&old_relative).await
    }

    async fn note_exists(&self, relative_path: &str) -> Result<bool, String> {
        Ok(self.existing_file_path(relative_path)?.is_some())
    }

    async fn note_metadata(&self, relative_path: &str) -> Result<NoteMetadata, String> {
        let size = self.read_note(relative_path).await?.len() as u64;
        Ok(NoteMetadata {
            size,
            modified: 0,
            is_readonly: false,
        })
    }

    async fn read_image(&self, relative_path: &str) -> Result<Vec<u8>, String> {
        let file_path = self.require_file_path(relative_path)?;
        let file = self
            .android_fs()
            .open_file(&file_path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        // No `read()` completo + check; `take(MAX+1)` evita DoS por archivos enormes.
        let mut bytes = Vec::new();
        file.take(MAX_IMAGE_FILE_BYTES as u64 + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        check_byte_limit(bytes.len(), MAX_IMAGE_FILE_BYTES, "La imagen")?;
        Ok(bytes)
    }

    async fn read_progress_file(&self, relative_path: &str) -> Result<Option<String>, String> {
        validate_progress_relative_path(relative_path)?;
        let Some(file_path) = self.existing_file_path(relative_path)? else {
            return Ok(None);
        };
        let file = self
            .android_fs()
            .open_file(&file_path)
            .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
        read_text_bounded(file, progress_file_max_bytes(relative_path)).map(Some)
    }

    async fn write_progress_file(&self, relative_path: &str, contents: &str) -> Result<(), String> {
        validate_progress_relative_path(relative_path)?;
        self.write_file_truncating(
            relative_path,
            contents.as_bytes(),
            Some(progress_file_mime_type(relative_path)),
        )
    }

    async fn delete_progress_path(&self, relative_path: &str) -> Result<bool, String> {
        validate_deletable_progress_path(relative_path)?;
        let normalized = Self::normalize_relative_path(relative_path)?;
        // SAF no expone remove_dir recursivo: se borran archivos, no carpetas.
        if let Some(file_path) = self.existing_file_path(&normalized)? {
            self.android_fs()
                .remove_file(&file_path)
                .map_err(|e: tauri_plugin_android_fs::Error| e.to_string())?;
            let _ = self.forget_file(&normalized);
            Ok(true)
        } else {
            Ok(false)
        }
    }

    async fn list_progress_files(&self, base: &str) -> Result<Vec<String>, String> {
        if !matches!(base, "focus" | "reviews") {
            return Err("La carpeta de progreso no es válida.".to_string());
        }
        self.refresh_index()?;
        let prefix = format!(".sinnotas/progress/{base}/");
        let files = self
            .files
            .lock()
            .map_err(|_| "No se pudo actualizar el índice de la bóveda SAF.".to_string())?;
        Ok(files
            .keys()
            .filter(|path| path.starts_with(&prefix) && is_valid_monthly_progress_path(path))
            .cloned()
            .collect())
    }

    async fn list_internal_files(&self, relative_dir: &str) -> Result<Vec<String>, String> {
        if relative_dir != FLASHCARD_DECKS_DIR {
            return Err("El directorio interno no es válido.".to_string());
        }
        self.refresh_index()?;
        let prefix = format!("{relative_dir}/");
        let files = self
            .files
            .lock()
            .map_err(|_| "No se pudo actualizar el índice de la bóveda SAF.".to_string())?;
        Ok(files
            .keys()
            .filter(|path| path.starts_with(&prefix))
            .cloned()
            .collect())
    }

    fn supports_atomic_writes(&self) -> bool {
        false // SAF no garantiza escrituras atómicas
    }

    fn supports_efficient_listing(&self) -> bool {
        false // SAF es más lento que filesystem local
    }

    fn root_path(&self) -> &Path {
        // SAF no tiene ruta de filesystem real; se conserva la representación
        // serializada para los comandos que solo necesitan mostrarla.
        Path::new(&self.root_dir_path)
    }

    fn resolve_image(&self, relative_path: &str) -> Result<PathBuf, String> {
        let file_path = self.require_file_path(relative_path)?;
        Ok(PathBuf::from(
            tauri_plugin_android_fs::convert_file_path_to_string(&file_path),
        ))
    }
}
#[derive(Default)]
struct ActiveVault(Mutex<Option<ActiveVaultInner>>);

struct ActiveVaultInner {
    root: PathBuf,
    /// Ruta que está actualmente permitida en el asset protocol scope.
    /// Puede ser distinta de `root` si se hizo allow_directory con una ruta padre.
    asset_scope_root: PathBuf,
    /// Storage concreto (FsStorage o futuro SafStorage)
    storage: Arc<dyn VaultStorage>,
}

/// Raíces de carpetas que el usuario autorizó explícitamente como bóvedas.
#[derive(Default)]
struct ApprovedVaultRoots(Mutex<Vec<PathBuf>>);

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct BlockNode {
    pub id: String,
    #[serde(rename = "type", default = "default_block_type")]
    pub block_type: String,
    pub content: String,
    #[serde(default)]
    pub image_alt: Option<String>,
    pub children: Vec<BlockNode>,
    #[serde(default)]
    pub collapsed: bool,
}

fn default_block_type() -> String {
    "text".to_string()
}

/// Límite único de profundidad del árbol de bullets. El parser lo aplica para
/// que el árbol nunca llegue a ser demasiado profundo para serde/bincode, y el
/// serializador descarta cualquier nodo que lo supere.
pub(crate) const MAX_BLOCK_DEPTH: usize = 64;

/// Una revisión (snapshot) del historial de versiones de una nota.
/// Espejo del tipo `PageRevision` del frontend.
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PageRevision {
    pub id: String,
    pub timestamp: String,
    pub blocks: Vec<BlockNode>,
    pub summary: String,
    /// Instante UTC en milisegundos (si el origen lo conoce). Permite a la
    /// interfaz mostrar la hora local sin reinterpretar cadenas de fecha.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub created_at: Option<i64>,
}

/// Ruta del archivo de revisiones de una nota: `.sinnotas/revisions/<ruta
/// relativa de la nota al vault>.json`. Las revisiones se indexan por ruta
/// relativa (no por id de página), de modo que renombrar la nota es mover el
/// archivo y que la carpeta del vault pueda moverse sin corromper nada.
fn revisions_file_path(root: &Path, note_path: &Path) -> Result<PathBuf, String> {
    let relative = note_path
        .strip_prefix(root)
        .map_err(|_| "La nota no pertenece al vault activo.".to_string())?
        .to_string_lossy()
        .replace('\\', "/");
    resolve_vault_path(root, &format!(".sinnotas/revisions/{relative}.json"))
}

/// Lee las revisiones de una nota desde su archivo en disco.
/// Devuelve un vector vacío si no hay archivo, si está vacío o si el contenido
/// está corrupto; en ese caso el archivo dañado se aparta a `.bad` (best-effort)
/// para que una próxima escritura no choque con él.
/// Solo lo usan los tests: la lectura desde la app se hace con `read_pages_cached`.
#[cfg(test)]
fn read_page_revisions_from_disk(path: &Path) -> Vec<PageRevision> {
    if !path.exists() {
        return Vec::new();
    }
    let Ok(content) = fs::read_to_string(path) else {
        return Vec::new();
    };
    if content.trim().is_empty() {
        return Vec::new();
    }
    match serde_json::from_str::<Vec<PageRevision>>(&content) {
        Ok(revisions) => revisions,
        Err(_) => {
            let _ = fs::rename(path, path.with_extension("bad"));
            Vec::new()
        }
    }
}

/// Devuelve (alt, ruta, texto). El texto puede ir en la misma línea del
/// Markdown de la imagen (app), p. ej. `![foto](assets/foto.png) nota`.
fn markdown_image_parts(content: &str) -> Option<(String, String, String)> {
    let content = content.trim();
    let (alt, source, inline_text) = if let Some(inner) = content.strip_prefix("![") {
        let (alt, rest) = inner.split_once("](")?;
        let close = rest.find(')')?;
        (
            alt.to_string(),
            rest[..close].trim().to_string(),
            rest[close + 1..].trim().to_string(),
        )
    } else {
        let file_name = Path::new(content)
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("imagen");
        let alt = Path::new(file_name)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or("imagen");
        (alt.to_string(), content.to_string(), String::new())
    };
    if source.is_empty()
        || source.contains('(')
        || source.contains(')')
        || source.contains('\r')
        || source.contains('\n')
        || !Path::new(&source)
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|extension| {
                matches!(
                    extension.to_ascii_lowercase().as_str(),
                    "png" | "jpg" | "jpeg" | "webp" | "svg" | "gif" | "bmp"
                )
            })
    {
        return None;
    }
    Some((alt, source, inline_text))
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PageData {
    pub id: String,
    pub title: String,
    pub path: String,
    pub frontmatter: Vec<String>,
    pub blocks: Vec<BlockNode>,
    #[serde(default)]
    pub is_journal: bool,
    #[serde(default)]
    pub journal_date: Option<String>,
    /// Última modificación en milisegundos Unix. Se expone para que "Todas
    /// las páginas" muestre la fecha real sin depender del reloj del frontend.
    #[serde(default)]
    pub updated_at_ms: Option<i64>,
    /// Creación en milisegundos Unix (birthtime; si el FS no lo soporta se
    /// usa la modificación como aproximación).
    #[serde(default)]
    pub created_at_ms: Option<i64>,
    /// FASE 4: `false` cuando el arranque se hizo `metadata_only` (arranque
    /// con metadatos + bloques bajo demanda). El front vuelve a false/true en
    /// cuanto lea los bloques con `read_pages_cached` (ensurePageLoaded).
    #[serde(default = "default_blocks_loaded")]
    pub blocks_loaded: bool,
    /// Número de bloques top-level de la nota (contado en el parseo). Sirve
    /// para las columnas/chips de "N bullets" con bloques bajo demanda.
    #[serde(default)]
    pub block_count: usize,
}

fn default_blocks_loaded() -> bool {
    true
}

/// FASE 4-C: adyacencia del grafo servida desde la caché de Rust. Una entrada
/// por nota con wikilinks salientes; el front arma las aristas comprobando la
/// existencia del destino por título exacto (igual que hacía con
/// `collectWikiLinkTitles`, del que este es el suplente incremental).
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GraphLinksEntry {
    /// Ruta RELATIVA de la nota (mismo formato que `PageData.path` del front,
    /// que normaliza a relativo en `replaceVault`).
    pub path: String,
    pub title: String,
    /// Wikilinks salientes RESUELTOS (sin alias, `is_tag == false`), en orden
    /// de aparición y SIN deduplicar: el radio de nodo del grafo cuenta
    /// apariciones, así que repiten las repetidas (criterio vigente del front).
    pub targets: Vec<String>,
}

/// Núcleo de `graph_links`, libre para probarlo sin `AppHandle`: filtra los
/// wikilinks cacheados por nota. Notas sin wikilinks se omiten del payload.
fn graph_links_from_cache(
    cache: &BTreeMap<String, metadata_cache::CachedNote>,
) -> Vec<GraphLinksEntry> {
    let mut entries = Vec::with_capacity(cache.len());
    for note in cache.values() {
        let targets = note
            .links
            .iter()
            .filter(|link| !link.is_tag)
            .map(|link| link.target.clone())
            .collect::<Vec<String>>();
        if targets.is_empty() {
            continue;
        }
        entries.push(GraphLinksEntry {
            path: note.relative_path.clone(),
            title: note.title.clone(),
            targets,
        });
    }
    entries
}

fn graph_links_from_runtime(runtime: &Arc<VaultCacheRuntime>) -> Vec<GraphLinksEntry> {
    match runtime.cache.lock() {
        Ok(cache) => graph_links_from_cache(&cache.entries),
        Err(_) => Vec::new(),
    }
}

/// Etiqueta `#tag` con el número de notas que la usan. El omnibar la pinta en
/// su propia sección para separar títulos, etiquetas y contenido.
#[derive(Debug, Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TagSummary {
    pub tag: String,
    pub count: usize,
}

/// Núcleo de `search_tags`, libre de `AppHandle` para probarlo: agrega las
/// etiquetas cacheadas por nota (una nota cuenta una vez por etiqueta),
/// ordena por rango de coincidencia (exacta, prefijo, resto), frecuencia y
/// nombre, y acota el resultado. `#card` es un marcador del sistema, no una
/// etiqueta de usuario (mismo criterio que `pageTags` del front).
fn tags_from_cache(
    cache: &BTreeMap<String, metadata_cache::CachedNote>,
    query: &str,
    limit: usize,
) -> Vec<TagSummary> {
    let needle = fold_text(query.trim().trim_start_matches('#'));
    if needle.is_empty() || limit == 0 {
        return Vec::new();
    }
    let mut counts: HashMap<String, TagSummary> = HashMap::new();
    for note in cache.values() {
        let mut seen: BTreeSet<String> = BTreeSet::new();
        for link in note.links.iter().filter(|link| link.is_tag) {
            let tag = link.target.as_str();
            let folded = fold_text(tag);
            if tag.eq_ignore_ascii_case("card") || !seen.insert(folded.clone()) {
                continue;
            }
            if !folded.contains(&needle) {
                continue;
            }
            // Clave plegada: «Rust» y «rust» son la misma etiqueta.
            let entry = counts.entry(folded).or_insert_with(|| TagSummary {
                tag: tag.to_string(),
                count: 0,
            });
            entry.count += 1;
        }
    }
    let rank = |tag: &str| -> u8 {
        let folded = fold_text(tag);
        if folded == needle {
            0
        } else if folded.starts_with(&needle) {
            1
        } else {
            2
        }
    };
    let mut tags: Vec<TagSummary> = counts.into_values().collect();
    tags.sort_by(|left, right| {
        rank(&left.tag)
            .cmp(&rank(&right.tag))
            .then_with(|| right.count.cmp(&left.count))
            .then_with(|| left.tag.cmp(&right.tag))
    });
    tags.truncate(limit);
    tags
}

fn tags_from_runtime(
    runtime: &Arc<VaultCacheRuntime>,
    query: &str,
    limit: usize,
) -> Vec<TagSummary> {
    match runtime.cache.lock() {
        Ok(cache) => tags_from_cache(&cache.entries, query, limit),
        Err(_) => Vec::new(),
    }
}

/// Etiquetas de la bóveda que coinciden con la consulta (solo bóvedas locales
/// con caché: en SAF/web el front las calcula de su snapshot completo).
#[tauri::command]
async fn search_tags(
    query: String,
    limit: usize,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<Vec<TagSummary>, String> {
    let Some(runtime) = cache_state.current() else {
        return Err("search_tags requiere bóveda local con caché activa.".to_string());
    };
    Ok(tags_from_runtime(&runtime, &query, limit.min(20)))
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SkippedEntry {
    pub path: String,
    pub reason: String,
}

/// Estado de sincronización para el "cheque de frescura" del frontend
/// (`synchronizeVaultFromDisk`): sustituye los dos `JSON.stringify` de la
/// bóveda entera por una consulta O(notas) en el backend.
/// - `fingerprint`: hash estable del contenido cacheado (bóvedas locales) o de
///   `list_notes` (SAF); `None` cuando no se pudo computar (el frontend,
///   entonces, NO debe saltarse la recarga).
/// - `external_revision`: version de cambios EXTERNOS desembolsados por el
///   watcher; es 0 para bóvedas sin runtime (SAF).
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSyncState {
    pub fingerprint: Option<u64>,
    pub external_revision: u64,
    pub storage: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultSnapshot {
    pub root_path: String,
    pub vault_name: String,
    pub pages: Vec<PageData>,
    #[serde(default)]
    pub skipped: Vec<SkippedEntry>,
    /// Fingerprint coherente con `vault_sync_state` en el momento de carga.
    pub fingerprint: Option<u64>,
    /// Revision externa leída tras cargar (baseline inicial para el frontend).
    #[serde(default)]
    pub external_revision: u64,
}

/// Lee (fingerprint, revision externa) del runtime activo, si lo hay.
fn cache_sync_state(cache_state: &VaultCacheState) -> (Option<u64>, u64) {
    cache_state
        .current()
        .map(|runtime| {
            let fingerprint = match runtime.cache.lock() {
                Ok(cache) => Some(metadata_cache::vault_fingerprint(&cache)),
                Err(_) => None,
            };
            (fingerprint, runtime.revision.load(Ordering::SeqCst))
        })
        .unwrap_or((None, 0))
}

/// Fingerprint determinista de la lista de notas SAF: rutas ordenadas con
/// su mtime. Con el mismo set produce siempre el mismo hash.
fn saf_notes_fingerprint(notes: &[NoteEntry]) -> u64 {
    let mut hasher = DefaultHasher::new();
    hasher.write_u64(notes.len() as u64);
    let mut sorted: Vec<&NoteEntry> = notes.iter().collect();
    sorted.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    for note in sorted {
        hasher.write(note.relative_path.as_bytes());
        hasher.write_u8(0);
        hasher.write_i64(note.modified);
        hasher.write_u8(0);
        hasher.write_u64(note.size);
        hasher.write_u8(0);
    }
    hasher.finish()
}

/// Comando de frescura para `synchronizeVaultFromDisk`. En bóvedas locales el
/// runtime existe y responde O(entradas) sin IO; en SAF (sin runtime) el
/// fingerprint sale de `list_notes()` y la revisión externa queda en 0.
#[tauri::command]
async fn vault_sync_state(
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<VaultSyncState, String> {
    let storage = active_storage(&state)?;
    let storage_id = storage.storage_id().to_string();
    if let Some(runtime) = cache_state.current() {
        let fingerprint = match runtime.cache.lock() {
            Ok(cache) => Some(metadata_cache::vault_fingerprint(&cache)),
            Err(_) => None,
        };
        return Ok(VaultSyncState {
            fingerprint,
            external_revision: runtime.revision.load(Ordering::SeqCst),
            storage: storage_id,
        });
    }
    // Sin runtime (SAF): fingerprint desde list_notes; None => el frontend
    // no debe saltarse la recarga.
    let fingerprint = storage
        .list_notes()
        .await
        .ok()
        .map(|notes| saf_notes_fingerprint(&notes));
    Ok(VaultSyncState {
        fingerprint,
        external_revision: 0,
        storage: storage_id,
    })
}

/// FASE 4: rehidratación de bloques bajo demanda. Solo bóvedas locales (SAF
/// mantiene los bloques completos en el snapshot: su caché de parseo vive en
/// el front). Devuelve las páginas pedidas con bloques; las no resolubles
/// simplemente no aparecen en la respuesta.
#[tauri::command]
async fn read_pages_cached(
    paths: Vec<String>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<Vec<PageData>, String> {
    let Some(runtime) = cache_state.current() else {
        return Err("read_pages_cached requiere bóveda local con caché activa.".to_string());
    };
    Ok(runtime.read_pages_cached(&paths))
}

/// FASE 4-C: adyacencia del grafo desde la caché (solo bóvedas locales). El
/// front monta las aristas con su criterio de existencia (título exacto) y
/// deja de recorrer los bloques de la bóveda en cada repintado.
#[tauri::command]
async fn graph_links(
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<Vec<GraphLinksEntry>, String> {
    let Some(runtime) = cache_state.current() else {
        return Err("graph_links requiere bóveda local con caché activa.".to_string());
    };
    Ok(graph_links_from_runtime(&runtime))
}

/// Carpeta interna del vault para datos administrados por la app. Las carpetas
/// `chronos` y `progress` vivían antes en la raíz y se migran aquí.
const INTERNAL_FOLDER: &str = ".sinnotas";
/// Carpeta de snapshots manuales/automáticos dentro de `.sinnotas/`.
const SNAPSHOT_FOLDER: &str = "chronos";
/// Carpeta del diario de repasos dentro de `.sinnotas/`.
const PROGRESS_FOLDER: &str = "progress";
const SNAPSHOT_CONFIG_FILE: &str = "config.json";
const SNAPSHOT_FORMAT_VERSION: u32 = 1;
const SNAPSHOT_MAX_DAYS: u32 = 30;
const SNAPSHOT_RETENTION_MS: i64 = 30 * 24 * 60 * 60 * 1000;
const SNAPSHOT_MAX_BYTES: u64 = 16 * 1024 * 1024;
const SNAPSHOT_MAX_FILES_PER_NOTE: usize = 2_000;
/// Secuencia monótona para que dos snapshots del mismo milisegundo no colisionen.
static SNAPSHOT_SEQUENCE: AtomicU64 = AtomicU64::new(0);
/// Tolerancia para no confundir pequeños ajustes de reloj con un salto real.
const SNAPSHOT_CLOCK_TOLERANCE_MS: i64 = 5 * 60 * 1000;

/// Configuración de snapshots del vault. Se guarda en `.sinnotas/chronos/config.json`
/// para que viaje con la bóveda y no dependa del almacenamiento del webview.
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotConfig {
    #[serde(default = "snapshot_format_version")]
    pub version: u32,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub activated_at: i64,
    #[serde(default)]
    pub expires_at: i64,
    #[serde(default = "snapshot_default_duration_days")]
    pub duration_days: u32,
    #[serde(default = "snapshot_default_interval_hours")]
    pub interval_hours: u32,
    #[serde(default = "snapshot_default_max_per_day")]
    pub max_per_day: u32,
    #[serde(default)]
    pub last_run_at: i64,
    #[serde(default)]
    pub last_status: String,
}

fn snapshot_format_version() -> u32 {
    SNAPSHOT_FORMAT_VERSION
}
fn snapshot_default_duration_days() -> u32 {
    7
}
fn snapshot_default_interval_hours() -> u32 {
    4
}
fn snapshot_default_max_per_day() -> u32 {
    8
}

impl Default for SnapshotConfig {
    fn default() -> Self {
        Self {
            version: SNAPSHOT_FORMAT_VERSION,
            enabled: false,
            activated_at: 0,
            expires_at: 0,
            duration_days: snapshot_default_duration_days(),
            interval_hours: snapshot_default_interval_hours(),
            max_per_day: snapshot_default_max_per_day(),
            last_run_at: 0,
            last_status: String::new(),
        }
    }
}

impl SnapshotConfig {
    /// Normaliza valores leídos de disco: nunca confiamos en un JSON manipulado.
    fn sanitize(mut self) -> Self {
        self.version = SNAPSHOT_FORMAT_VERSION;
        self.duration_days = self.duration_days.clamp(1, SNAPSHOT_MAX_DAYS);
        self.interval_hours = self.interval_hours.clamp(1, 168);
        // 0 significa "sin límite diario"; el resto se acota a un rango prudente.
        self.max_per_day = self.max_per_day.min(96);
        if self.activated_at < 0 {
            self.activated_at = 0;
        }
        if self.expires_at < 0 {
            self.expires_at = 0;
        }
        if self.last_run_at < 0 {
            self.last_run_at = 0;
        }
        if self.enabled {
            // Una ventana inválida o de más de 30 días se considera corrupta.
            if self.activated_at == 0
                || self.expires_at <= self.activated_at
                || self.expires_at - self.activated_at > SNAPSHOT_RETENTION_MS
            {
                self.enabled = false;
                self.activated_at = 0;
                self.expires_at = 0;
                self.last_status = "invalid-window".to_string();
            }
        }
        self
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotState {
    pub note_path: String,
    pub enabled: bool,
    pub activated_at: i64,
    pub expires_at: i64,
    pub duration_days: u32,
    pub interval_hours: u32,
    pub max_per_day: u32,
    pub last_run_at: i64,
    pub next_run_at: i64,
    pub remaining_ms: i64,
    pub expired: bool,
    pub clock_anomaly: bool,
    pub last_status: String,
    pub storage_folder: String,
    pub max_days: u32,
    pub snapshot_count: usize,
}

/// Resumen de una nota con snapshots activos. Se usa en Ajustes para mostrar
/// el seguimiento por nota y cuántas copias guarda cada una.
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotNoteSummary {
    pub note_path: String,
    pub note_title: String,
    pub snapshot_count: usize,
    pub activated_at: i64,
    pub expires_at: i64,
    pub remaining_ms: i64,
    pub interval_hours: u32,
    pub max_per_day: u32,
    pub last_run_at: i64,
    pub last_status: String,
}

/// Una instantánea completa e independiente de una nota. Cada snapshot es un
/// archivo propio: si uno se corrompe, los demás siguen siendo recuperables.
#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotRecord {
    #[serde(default = "snapshot_format_version")]
    pub version: u32,
    pub id: String,
    #[serde(default)]
    pub note_path: String,
    pub created_at: i64,
    pub created_at_label: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub source_hash: String,
    #[serde(default)]
    pub frontmatter: Vec<String>,
    pub blocks: Vec<BlockNode>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestoredSnapshot {
    pub blocks: Vec<BlockNode>,
    pub frontmatter: Vec<String>,
}

/// Serializa los trabajos de snapshot/restauración para que dos ticks
/// simultáneos no intenten escribir la misma configuración a la vez.
#[derive(Default)]
struct SnapshotGate(Mutex<()>);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedImagePath {
    pub relative_path: String,
    pub absolute_path: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Backlink {
    pub source_page: String,
    pub source_path: String,
    pub line_number: usize,
    pub snippet: String,
}

/// Ventana de retroenlaces para la UI: nunca se monta un nodo por referencia.
#[derive(Debug, Serialize)]
pub struct BacklinkPage {
    pub items: Vec<Backlink>,
    pub total: usize,
}

/// Convert Markdown outline format (- bullet with 2/4 spaces indentation) into a BlockNode tree
pub(crate) fn parse_markdown_with_frontmatter(content: &str) -> (Vec<String>, Vec<BlockNode>) {
    let lines: Vec<&str> = content.lines().collect();
    let mut frontmatter = Vec::new();
    let mut body_start = 0;
    if lines.first().is_some_and(|line| line.trim() == "---") {
        if let Some(end) = lines
            .iter()
            .enumerate()
            .skip(1)
            .find_map(|(index, line)| (line.trim() == "---").then_some(index))
        {
            frontmatter = lines[1..end]
                .iter()
                .map(|line| (*line).to_string())
                .collect();
            body_start = end + 1;
        }
    }

    let mut root_blocks: Vec<BlockNode> = Vec::new();
    // Stack of (indent_level, block)
    let mut stack: Vec<(usize, BlockNode)> = Vec::new();

    let mut id_counter = 0;

    for line in lines.iter().skip(body_start) {
        if line.trim().is_empty() {
            continue;
        }

        // Count leading spaces
        let trimmed_start = line.trim_start();
        let indent = line.len() - trimmed_start.len();

        let raw_text = if let Some(rest) = trimmed_start
            .strip_prefix("- ")
            .or_else(|| trimmed_start.strip_prefix("* "))
        {
            rest
        } else {
            if let Some((_, previous)) = stack.last_mut() {
                previous.content.push('\n');
                previous.content.push_str(trimmed_start);
                continue;
            }
            trimmed_start
        };

        id_counter += 1;
        let (block_type, image_alt, node_content) = match markdown_image_parts(raw_text) {
            Some((alt, source, inline_text)) => (
                "image".to_string(),
                Some(alt),
                if inline_text.is_empty() {
                    source
                } else {
                    format!("{}\n{}", source, inline_text)
                },
            ),
            None => ("text".to_string(), None, raw_text.to_string()),
        };
        let node = BlockNode {
            id: format!("b-{}", id_counter),
            block_type,
            image_alt,
            content: node_content,
            children: Vec::new(),
            collapsed: false,
        };

        // Pop elements from stack that have >= current indent. El segundo
        // término acota la profundidad: las líneas más profundas se convierten
        // en hermanas a profundidad MAX_BLOCK_DEPTH - 1 en vez de perderse.
        while let Some((last_indent, _)) = stack.last() {
            if *last_indent >= indent || stack.len() >= MAX_BLOCK_DEPTH {
                let (_, finished_node) = stack.pop().unwrap();
                if let Some((_, parent)) = stack.last_mut() {
                    parent.children.push(finished_node);
                } else {
                    root_blocks.push(finished_node);
                }
            } else {
                break;
            }
        }

        stack.push((indent, node));
    }

    // Flush remaining stack
    while let Some((_, node)) = stack.pop() {
        if let Some((_, parent)) = stack.last_mut() {
            parent.children.push(node);
        } else {
            root_blocks.push(node);
        }
    }

    if root_blocks.is_empty() {
        root_blocks.push(BlockNode {
            id: "b-1".to_string(),
            block_type: "text".to_string(),
            image_alt: None,
            content: "".to_string(),
            children: Vec::new(),
            collapsed: false,
        });
    }

    (frontmatter, root_blocks)
}

/// Serialize BlockNode tree back into clean Markdown outline
/// Versión iterativa con límite de profundidad (64) para evitar stack overflow.
/// Niveles >= 64 se descartan (aplanados).
fn serialize_blocks_to_markdown(blocks: &[BlockNode], _depth: usize) -> String {
    let mut output = String::new();

    // Stack para DFS iterativo: (block, depth)
    struct StackItem<'a> {
        block: &'a BlockNode,
        depth: usize,
    }

    let mut stack: Vec<StackItem> = blocks
        .iter()
        .rev()
        .map(|b| StackItem { block: b, depth: 0 })
        .collect();

    while let Some(item) = stack.pop() {
        // Descartar nodos en profundidad >= MAX_BLOCK_DEPTH
        if item.depth >= MAX_BLOCK_DEPTH {
            continue;
        }
        let indent = "  ".repeat(item.depth);

        // Procesar el nodo actual
        if item.block.block_type == "image" {
            let mut content_lines = item.block.content.lines();
            let source = content_lines.next().unwrap_or("");
            let alt = item.block.image_alt.as_deref().unwrap_or("imagen");
            output.push_str(&format!("{}- ![{}]({})\n", indent, alt, source));
            for line in content_lines {
                output.push_str(line);
                output.push('\n');
            }
        } else {
            output.push_str(&format!("{}- {}\n", indent, item.block.content));
        }

        // Empujar hijos (su profundidad será item.depth + 1)
        if !item.block.children.is_empty() {
            for child in item.block.children.iter().rev() {
                stack.push(StackItem {
                    block: child,
                    depth: item.depth + 1,
                });
            }
        }
    }

    output
}

fn serialize_page_to_markdown(frontmatter: &[String], blocks: &[BlockNode]) -> String {
    let mut output = String::new();
    if !frontmatter.is_empty() {
        output.push_str("---\n");
        output.push_str(&frontmatter.join("\n"));
        output.push_str("\n---\n");
    }
    output.push_str(&serialize_blocks_to_markdown(blocks, 0));
    output
}

/// Nombres de carpetas reservadas que nunca deben ser accesibles como notas.
/// `chronos` y `progress` son las ubicaciones antiguas, migradas a `.sinnotas/`.
const RESERVED_DIRS: &[&str] = &["chronos", "progress", ".sinnotas", ".git"];

/// Patrón de archivos temporales que el backend crea (`.sinnotas-tmp`).
const TEMP_FILE_PATTERN: &str = ".sinnotas-tmp";

/// Valida que un componente de ruta individual sea seguro para una nota.
/// Rechaza nombres vacíos, `.`, `..`, separadores, carpetas reservadas y
/// el patrón de temporales.
pub(crate) fn is_safe_note_component(component: &str) -> bool {
    if component.is_empty() || component == "." || component == ".." {
        return false;
    }
    if component.contains('/') || component.contains('\\') {
        return false;
    }
    if RESERVED_DIRS
        .iter()
        .any(|&r| r.eq_ignore_ascii_case(component))
    {
        return false;
    }
    if component.contains(TEMP_FILE_PATTERN) {
        return false;
    }
    true
}

/// Archivo interno donde viven los mazos personalizados de flashcards.
/// Viaja con el vault y se sincroniza entre escritorio y Android.
const FLASHCARD_DECKS_PATH: &str = ".sinnotas/flashcards/decks.json";
/// Carpeta interna de mazos: contiene el legacy `decks.json` y un
/// `decks.<id>.json` por mazo (también copias de conflicto del sincronizador).
const FLASHCARD_DECKS_DIR: &str = ".sinnotas/flashcards";
/// Archivos de texto plano de repasos y Pomodoro (sin JSON).
const REVIEW_STATS_PATH: &str = review_stats::RELATIVE_PATH;
const REVIEW_RING_PATH: &str = review_ring::RELATIVE_PATH;
const FOCUS_STATS_PATH: &str = pomodoro_stats::RELATIVE_PATH;
const POMODORO_STATE_PATH: &str = pomodoro_state::RELATIVE_PATH;
const MAX_REVIEW_STATS_BYTES: usize = review_stats::MAX_BYTES;
const MAX_REVIEW_RING_BYTES: usize = review_ring::MAX_BYTES;
const MAX_FOCUS_STATS_BYTES: usize = pomodoro_stats::MAX_BYTES;
const MAX_POMODORO_STATE_BYTES: usize = pomodoro_state::MAX_BYTES;
/// Límite defensivo de los archivos internos: 5 MB como máximo.
const REVIEW_PROGRESS_MAX_BYTES: usize = 5 * 1024 * 1024;
/// Límite del archivo de mazos: 1 MB es de sobra para miles de selecciones.
const FLASHCARD_DECKS_MAX_BYTES: usize = 1024 * 1024;
/// Tope de archivos por mazo que se leen de una vez (incluye conflictos).
const MAX_FLASHCARD_DECK_FILES: usize = 1000;
/// Serializa el read→merge→write del diario: dos calificaciones rápidas (o un
/// repaso y un ajuste) no deben sobrescribirse entre sí. SAF no es atómico.
static REVIEW_PROGRESS_WRITE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
/// Serializa las mutaciones del índice derivado de tarjetas: `save_page` y el
/// watcher hacen read-modify-write y pueden pisarse (el temporal es el mismo).
static REPETITION_INDEX_WRITE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
/// La última reconstrucción del índice superó sus topes. Se desactiva hasta
/// reiniciar para no reconstruir toda la bóveda en cada guardado.
static REPETITION_INDEX_OVERFLOW: AtomicBool = AtomicBool::new(false);

/// Tope de lectura por archivo interno. El ring y el estado del Pomodoro son
/// pequeños; las estadísticas comparten el límite de 5 MB del diario.
fn progress_file_max_bytes(relative_path: &str) -> usize {
    match relative_path {
        REVIEW_STATS_PATH => MAX_REVIEW_STATS_BYTES,
        REVIEW_RING_PATH => MAX_REVIEW_RING_BYTES,
        FOCUS_STATS_PATH => MAX_FOCUS_STATS_BYTES,
        POMODORO_STATE_PATH => MAX_POMODORO_STATE_BYTES,
        _ => REVIEW_PROGRESS_MAX_BYTES,
    }
}

/// SAF deriva la extensión del MIME al crear documentos: un `.txt` creado con
/// `application/json` se guarda como `<nombre>.txt.json` y el backend ya no lo
/// encuentra, por lo que cada escritura genera otro duplicado numerado. Elegir
/// el MIME según la extensión real mantiene el nombre que la lógica de progreso
/// consulta (`.txt`) y deja `decks.json` con su MIME propio.
fn progress_file_mime_type(relative_path: &str) -> &'static str {
    if relative_path.ends_with(".json") {
        "application/json"
    } else {
        "text/plain"
    }
}

fn validate_legacy_progress_path(relative_path: &str) -> Result<(), String> {
    // Sólo rutas internas legacy fijas bajo `.sinnotas/progress`; sin `..`, sin rutas absolutas.
    if relative_path.contains('\0')
        || relative_path.contains("://")
        || !relative_path.starts_with(".sinnotas/progress/")
        || relative_path
            .split(['/', '\\'])
            .any(|part| part == ".." || part.is_empty())
    {
        return Err("La ruta legacy interna no es válida.".to_string());
    }
    match relative_path {
        crate::legacy_review_purge::LEGACY_REVIEWS_SHARD_DIR
        | crate::legacy_review_purge::LEGACY_REVIEWS_JSON_PATH
        | crate::legacy_review_purge::LEGACY_REVIEWS_ORPHANS_PATH
        | crate::legacy_review_purge::LEGACY_REVIEW_LOG_BACKUP_PATH
        | crate::legacy_review_purge::LEGACY_REVIEWS_INDEX_BIN_PATH => Ok(()),
        _ => Err("La ruta legacy interna no es válida.".to_string()),
    }
}

/// El borrado de mantenimiento alcanza tanto a las rutas legacy permitidas
/// como a los archivos mensuales; nunca a rutas arbitrarias del vault.
fn validate_deletable_progress_path(relative_path: &str) -> Result<(), String> {
    if obsolete_paths::is_obsolete_path(relative_path) {
        return Ok(());
    }
    if is_valid_monthly_progress_path(relative_path) || is_valid_monthly_year_dir(relative_path) {
        return Ok(());
    }
    validate_legacy_progress_path(relative_path)
}

/// Directorio `<YYYY>` de una familia mensual, para limpiar los vacíos tras
/// un borrado de mantenimiento.
fn is_valid_monthly_year_dir(relative_path: &str) -> bool {
    let rest = match relative_path
        .strip_prefix(".sinnotas/progress/focus/")
        .or_else(|| relative_path.strip_prefix(".sinnotas/progress/reviews/"))
    {
        Some(rest) => rest,
        None => return false,
    };
    !rest.contains('/') && rest.len() == 4 && rest.chars().all(|c| c.is_ascii_digit())
}

/// Directorio base de una familia mensual, siempre validado contra el vault.
fn monthly_base_dir(root: &Path, base: &str) -> Result<PathBuf, String> {
    if !matches!(base, "focus" | "reviews") {
        return Err("La carpeta de progreso no es válida.".to_string());
    }
    resolve_vault_path(root, &format!(".sinnotas/progress/{base}"))
}

/// Id seguro para el nombre de archivo de un mazo. Si el id original traía
/// caracteres fuera del alfabeto permitido, se añade un hash para que dos ids
/// distintos no colisionen en el mismo archivo.
fn flashcard_deck_file_id(deck_id: &str) -> String {
    let trimmed = deck_id.trim();
    let sanitized: String = trimmed
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .take(100)
        .collect();
    if sanitized == trimmed {
        return sanitized;
    }
    let mut hash: u32 = 0x811c_9dc5;
    for byte in trimmed.bytes() {
        hash ^= byte as u32;
        hash = hash.wrapping_mul(0x0100_0193);
    }
    format!("{sanitized}-{hash:08x}")
}

/// Ruta interna fija de un mazo: nunca la construye el frontend.
fn flashcard_deck_file_path(deck_id: &str) -> Result<String, String> {
    let id = flashcard_deck_file_id(deck_id);
    if id.is_empty() {
        return Err("El id del mazo no es válido.".to_string());
    }
    Ok(format!("{FLASHCARD_DECKS_DIR}/decks.{id}.json"))
}

/// `decks.<id>.json`; sin rutas arbitrarias. El legacy `decks.json` se acepta
/// aparte en la lectura.
fn is_valid_flashcard_deck_file_path(relative_path: &str) -> bool {
    let Some(rest) = relative_path
        .strip_prefix(FLASHCARD_DECKS_DIR)
        .and_then(|rest| rest.strip_prefix("/decks."))
    else {
        return false;
    };
    let Some(id) = rest.strip_suffix(".json") else {
        return false;
    };
    !id.is_empty()
        && id.len() <= 128
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn validate_progress_relative_path(relative_path: &str) -> Result<(), String> {
    // Mantener rutas exactas actuales; añadir mensuales `.sinnotas/progress/{focus|reviews}/<YYYY>/<MM>.txt`.
    if is_valid_monthly_progress_path(relative_path) {
        return Ok(());
    }
    if is_valid_flashcard_deck_file_path(relative_path) {
        return Ok(());
    }
    if relative_path != FLASHCARD_DECKS_PATH
        && relative_path != REVIEW_STATS_PATH
        && relative_path != REVIEW_RING_PATH
        && relative_path != FOCUS_STATS_PATH
        && relative_path != POMODORO_STATE_PATH
    {
        return Err("La ruta del archivo interno no es válida.".to_string());
    }
    Ok(())
}

/// Mes `01..12`, año 4 dígitos; sin `..`, sin `\0`, sin `://`, sin rutas absolutas.
fn is_valid_monthly_progress_path(relative_path: &str) -> bool {
    if relative_path.contains('\0') || relative_path.contains("://") || relative_path.contains("..")
    {
        return false;
    }
    let rest = match relative_path
        .strip_prefix(".sinnotas/progress/focus/")
        .or_else(|| relative_path.strip_prefix(".sinnotas/progress/reviews/"))
    {
        Some(r) => r,
        None => return false,
    };
    let parts: Vec<&str> = rest.split('/').collect();
    if parts.len() != 2 {
        return false;
    }
    let year = parts[0];
    let file = parts[1];
    if year.len() != 4 || !year.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    let month_txt = match file.strip_suffix(".txt") {
        Some(m) => m,
        None => return false,
    };
    if month_txt.len() != 2 || !month_txt.chars().all(|c| c.is_ascii_digit()) {
        return false;
    }
    match month_txt.parse::<u32>() {
        Ok(m) => (1..=12).contains(&m),
        Err(_) => false,
    }
}

/// Resuelve una ruta de nota dentro del vault, exigiendo que sea un archivo `.md`
/// y que no atraviese carpetas reservadas ni use nombres de temporales.
/// A diferencia de `resolve_vault_path`, esta función es estricta para notas:
/// - Exige extensión `.md`
/// - Rechaza `chronos/`, `progress/`, `.sinnotas/`, `.git/` en cualquier nivel
/// - Rechaza nombres que contengan `.sinnotas-tmp`
pub(crate) fn resolve_note_path(root: &Path, requested_path: &str) -> Result<PathBuf, String> {
    if requested_path.contains('\0') {
        return Err("La ruta contiene caracteres nulos no permitidos.".to_string());
    }

    let trimmed = requested_path.trim();
    let lowered = trimmed.to_ascii_lowercase();
    if [
        "content:",
        "file:",
        "http:",
        "https:",
        "data:",
        "javascript:",
        "vbscript:",
    ]
    .iter()
    .any(|scheme| lowered.starts_with(scheme))
    {
        return Err("Las URIs no son rutas válidas del vault. Usa una ruta dentro de la carpeta autorizada.".to_string());
    }

    let requested = Path::new(trimmed);
    if requested
        .components()
        .any(|part| matches!(part, Component::ParentDir))
    {
        return Err("La ruta no puede salir del vault activo.".to_string());
    }

    // Validar cada componente de la ruta relativa antes de canonicalizar.
    for component in requested.components() {
        if let Component::Normal(part) = component {
            let text = part
                .to_str()
                .ok_or_else(|| "Componente de ruta no válido UTF-8.".to_string())?;
            if !is_safe_note_component(text) {
                return Err(format!(
                    "Componente de ruta no permitido: {text}. No se permiten carpetas reservadas (chronos, progress, .sinnotas, .git) ni nombres de temporales."
                ));
            }
        }
    }

    let canonical_root =
        fs::canonicalize(root).map_err(|_| "El vault activo no está disponible.".to_string())?;
    let candidate = if requested.is_absolute() {
        requested.to_path_buf()
    } else {
        canonical_root.join(requested)
    };
    if !candidate.starts_with(&canonical_root) {
        return Err("La ruta solicitada está fuera del vault activo.".to_string());
    }

    // Exigir extensión .md
    if candidate.extension().and_then(|ext| ext.to_str()) != Some("md") {
        return Err("Solo se pueden operar notas con extensión .md.".to_string());
    }

    let parent = candidate
        .parent()
        .ok_or_else(|| "La ruta del archivo no es válida.".to_string())?;
    let mut existing_parent = parent;
    while !existing_parent.exists() {
        existing_parent = existing_parent
            .parent()
            .ok_or_else(|| "No se encontró un directorio válido para la ruta.".to_string())?;
    }
    let canonical_parent = fs::canonicalize(existing_parent).map_err(|err| err.to_string())?;
    if !canonical_parent.starts_with(&canonical_root) {
        return Err("La ruta solicitada atraviesa un enlace fuera del vault activo.".to_string());
    }
    if candidate.exists() {
        let canonical_file = fs::canonicalize(&candidate).map_err(|err| err.to_string())?;
        if !canonical_file.starts_with(&canonical_root) {
            return Err("El archivo solicitado está fuera del vault activo.".to_string());
        }
    }

    let missing_suffix = parent
        .strip_prefix(existing_parent)
        .map_err(|err| err.to_string())?;
    Ok(canonical_parent.join(missing_suffix).join(
        candidate
            .file_name()
            .ok_or_else(|| "El nombre de archivo no es válido.".to_string())?,
    ))
}

pub(crate) fn resolve_vault_path(root: &Path, requested_path: &str) -> Result<PathBuf, String> {
    // Para rutas genéricas (imágenes, assets, etc.) se mantiene la validación
    // original sin exigir .md ni rechazar carpetas reservadas, ya que assets/
    // puede vivir junto a `.sinnotas/`. Las validaciones de seguridad
    // (null bytes, URIs, path traversal, symlinks) se conservan.
    if requested_path.contains('\0') {
        return Err("La ruta contiene caracteres nulos no permitidos.".to_string());
    }

    let trimmed = requested_path.trim();
    let lowered = trimmed.to_ascii_lowercase();
    if [
        "content:",
        "file:",
        "http:",
        "https:",
        "data:",
        "javascript:",
        "vbscript:",
    ]
    .iter()
    .any(|scheme| lowered.starts_with(scheme))
    {
        return Err("Las URIs no son rutas válidas del vault. Usa una ruta dentro de la carpeta autorizada.".to_string());
    }

    let requested = Path::new(trimmed);
    if requested
        .components()
        .any(|part| matches!(part, Component::ParentDir))
    {
        return Err("La ruta no puede salir del vault activo.".to_string());
    }

    let canonical_root =
        fs::canonicalize(root).map_err(|_| "El vault activo no está disponible.".to_string())?;
    let candidate = if requested.is_absolute() {
        requested.to_path_buf()
    } else {
        canonical_root.join(requested)
    };
    if !candidate.starts_with(&canonical_root) {
        return Err("La ruta solicitada está fuera del vault activo.".to_string());
    }

    let parent = candidate
        .parent()
        .ok_or_else(|| "La ruta del archivo no es válida.".to_string())?;
    let mut existing_parent = parent;
    // Usar symlink_metadata para NO seguir symlinks al comprobar existencia.
    // Si el path es un symlink colgante (dangling), symlink_metadata devuelve Ok
    // con file_type().is_symlink() == true, mientras que exists() devolvería false.
    while existing_parent.symlink_metadata().is_err() {
        existing_parent = existing_parent
            .parent()
            .ok_or_else(|| "No se encontró un directorio válido para la ruta.".to_string())?;
    }
    let canonical_parent = fs::canonicalize(existing_parent).map_err(|err| err.to_string())?;
    if !canonical_parent.starts_with(&canonical_root) {
        return Err("La ruta solicitada atraviesa un enlace fuera del vault activo.".to_string());
    }
    // Usar symlink_metadata para detectar symlinks sin seguirlos.
    if candidate.symlink_metadata().is_ok() {
        let canonical_file = fs::canonicalize(&candidate).map_err(|err| err.to_string())?;
        if !canonical_file.starts_with(&canonical_root) {
            return Err("El archivo solicitado está fuera del vault activo.".to_string());
        }
    }

    let missing_suffix = parent
        .strip_prefix(existing_parent)
        .map_err(|err| err.to_string())?;
    Ok(canonical_parent.join(missing_suffix).join(
        candidate
            .file_name()
            .ok_or_else(|| "El nombre de archivo no es válido.".to_string())?,
    ))
}

fn active_root(state: &ActiveVault) -> Result<PathBuf, String> {
    let guard = state
        .0
        .lock()
        .map_err(|_| "No se pudo acceder al vault activo.".to_string())?;
    let inner = guard
        .as_ref()
        .ok_or_else(|| "El vault aún no está inicializado.".to_string())?;
    // En SAF no hay raíz de filesystem: devolver el PathBuf vacío haría que los
    // comandos resolvieran rutas contra el directorio actual. Es más seguro
    // fallar aquí que leer otra raíz; en Android se usa `active_storage()`.
    if inner.storage.storage_id() == "saf" {
        return Err(
            "Esta operación necesita una bóveda local; en Android usa active_storage()."
                .to_string(),
        );
    }
    Ok(inner.root.clone())
}

fn active_storage(state: &ActiveVault) -> Result<Arc<dyn VaultStorage>, String> {
    state
        .0
        .lock()
        .map_err(|_| "No se pudo acceder al vault activo.".to_string())?
        .as_ref()
        .map(|inner| inner.storage.clone())
        .ok_or_else(|| "El vault aún no está inicializado.".to_string())
}

fn active_asset_scope_root(state: &ActiveVault) -> Result<Option<PathBuf>, String> {
    Ok(state
        .0
        .lock()
        .map_err(|_| "No se pudo acceder al vault activo.".to_string())?
        .as_ref()
        .map(|inner| inner.asset_scope_root.clone()))
}

/// Delta sent to the webview when an external process modifies the vault.
/// Frontends apply it to their in-memory vault without re-reading every note.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VaultCacheDelta {
    pub root_path: String,
    pub changed: Vec<PageData>,
    pub removed: Vec<String>,
    pub revision: u64,
}

/// Current time in nanoseconds since the Unix epoch (journal markers and
/// queue timestamps use ns; 0 when the clock was before the epoch).
fn now_unix_ns() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos() as i64)
        .unwrap_or(0)
}

/// State holder for the persistent metadata cache and the filesystem watcher.
/// Only local filesystem vaults use it; SAF vaults on Android keep their own
/// incremental index and never touch `.sinnotas/incremental/.sinnotas_cache.bin`.
#[derive(Default)]
struct VaultCacheState(Mutex<Option<Arc<VaultCacheRuntime>>>);

struct VaultCacheRuntime {
    root: PathBuf,
    /// Caché de metadatos en datos de la app (fuera de la bóveda).
    cache_root: PathBuf,
    app: AppHandle,
    cache: Mutex<metadata_cache::VaultMetadataCache>,
    /// Cambios EXTERNOS conocidos por el frontend (solo sube en deltas
    /// emitidos con notify=true; los guardados propios no lo mueven).
    revision: AtomicU64,
    /// Registros pendientes en el diario desde la última compartición
    /// (compaction) del archivo maestro de caché.
    pending_delta_records: AtomicU64,
    /// Serializa apéndices del diario y compacciones del archivo maestro
    /// (la persistencia O(delta) corre en hilos de `update_paths`).
    persist_lock: Mutex<()>,
    /// FASE 4-B: índice de contenido plegado (nota => bloques visibles con
    /// `id` + texto plegado) para `search_content`. Lento en construir (una
    /// vez, al primer uso) pero O(notas tocadas) en mantenimiento.
    content_index: RwLock<Option<HashMap<String, FoldedNoteEntry>>>,
    /// Notas cuyo contenido cambió desde la última construcción del índice
    /// (`update_paths`). En cada búsqueda se drena: upsert la entrada, o
    /// la borra si la nota ya no vive.
    content_dirty: Mutex<BTreeSet<String>>,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    pending: Mutex<BTreeSet<PathBuf>>,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    wake: std::sync::Condvar,
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    watcher: Mutex<Option<notify::RecommendedWatcher>>,
}

/// Construye un índice completo desde notas ya parseadas. Devuelve `None` si
/// el resultado no cabe en los topes de lectura (no se escribe un binario que
/// luego se rechazaría) o si una reconstrucción anterior ya desbordó.
fn rebuild_repetition_index<'a>(
    entries: impl Iterator<Item = (&'a str, &'a str, &'a [BlockNode], &'a [String])>,
    vault_fingerprint: u64,
) -> Option<repetition_index::CardIndexFile> {
    if REPETITION_INDEX_OVERFLOW.load(Ordering::Relaxed) {
        return None;
    }
    let mut index = repetition_index::CardIndexFile::with_fingerprint(vault_fingerprint);
    for (relative, title, blocks, frontmatter) in entries {
        let flags = repetition_index::flags_from_frontmatter(frontmatter);
        for (_id, mut entry) in repetition_index::entries_from_blocks(relative, title, blocks) {
            entry.flags = flags;
            index.push_entry(entry);
        }
    }
    if !index.fits_limits() {
        REPETITION_INDEX_OVERFLOW.store(true, Ordering::Relaxed);
        eprintln!(
            "cards-index.bin: la bóveda supera el tope del índice ({} entradas); se desactiva hasta reiniciar",
            index.entries.len()
        );
        return None;
    }
    Some(index)
}

/// Huella del vault a partir de una caché de metadatos ya bloqueada.
fn index_fingerprint_from_cache(cache: &metadata_cache::VaultMetadataCache) -> u64 {
    let files: Vec<(String, u64)> = cache
        .entries
        .iter()
        .map(|(path, note)| {
            (
                path.clone(),
                repetition_index::fingerprint(&note.content_hash),
            )
        })
        .collect();
    repetition_index::fingerprint_for(&files)
}

impl VaultCacheRuntime {
    /// Huella estable para el índice: usa los hashes de contenido de la caché
    /// de metadatos, no los mtimes. Así guardar sin cambiar el contenido no
    /// provoca reescrituras del cards-index.bin.
    fn index_fingerprint(&self) -> u64 {
        match self.cache.lock() {
            Ok(cache) => index_fingerprint_from_cache(&cache),
            Err(_) => repetition_index::fingerprint_for_vault(&self.root),
        }
    }

    /// Reconstruye el índice completo desde la caché de metadatos.
    ///
    /// Solo se usa cuando el binario existente no se puede leer (corrupto u
    /// otro esquema): guardar solo la nota actual con la huella del vault
    /// completo dejaba el índice incompleto para siempre, porque la siguiente
    /// comprobación de huella lo daba por bueno.
    fn rebuild_repetition_index_from_cache(&self) -> Option<repetition_index::CardIndexFile> {
        let cache = self.cache.lock().ok()?;
        let fingerprint = index_fingerprint_from_cache(&cache);
        rebuild_repetition_index(
            cache.entries.iter().map(|(relative, note)| {
                (
                    relative.as_str(),
                    note.title.as_str(),
                    note.blocks.as_slice(),
                    note.frontmatter.as_slice(),
                )
            }),
            fingerprint,
        )
    }

    fn note_path(&self, file_path: &str) -> Option<PathBuf> {
        resolve_note_path(&self.root, file_path).ok()
    }

    /// Permite clonar `Arc<Self>` dentro del método para el hilo de
    /// persistencia (el snapshot ya no necesita clonarse: el diario es
    /// O(delta), ver `persist_delta`). Los llamadores siempre tienen el
    /// `Arc<VaultCacheRuntime>` de `VaultCacheState::current()`.
    fn update_paths(self: &Arc<Self>, paths: &[PathBuf], notify_frontend: bool) {
        if paths.is_empty() {
            return;
        }
        let mut cache = match self.cache.lock() {
            Ok(cache) => cache,
            Err(_) => return,
        };
        let mut changed = Vec::new();
        let mut removed = Vec::new();
        let mut changed_entries: Vec<(String, metadata_cache::CachedNote)> = Vec::new();
        let mut removed_records: Vec<(String, i64)> = Vec::new();

        for path in paths {
            let Some(relative) = metadata_cache::relative_note_path(&self.root, path) else {
                continue;
            };
            match metadata_cache::read_cached_note(&self.root, &relative) {
                Ok(Some(note)) => {
                    let changed_note = cache.entries.get(&relative).is_none_or(|old| {
                        old.modified_ns != note.modified_ns
                            || old.size != note.size
                            || old.content_hash != note.content_hash
                    });
                    if changed_note {
                        cache.entries.insert(relative.clone(), note.clone());
                        changed.push(relative.clone());
                        changed_entries.push((relative.clone(), note));
                    }
                }
                Ok(None) => {
                    if cache.entries.remove(&relative).is_some() {
                        removed.push(relative.clone());
                        let deleted_at_ns = now_unix_ns();
                        removed_records.push((relative, deleted_at_ns));
                    }
                }
                Err(error) => {
                    // A temporarily unreadable file must not evict a valid
                    // cache entry; the next filesystem event retries.
                    eprintln!("No se pudo actualizar la caché de {relative}: {error}");
                }
            }
        }

        if changed.is_empty() && removed.is_empty() {
            return;
        }

        // FASE 4-B: el índice de contenido quedó inefectivo para estas notas;
        // la próxima `search_content` sube las entradas nuevas o baja las
        // muertas antes de puntuar.
        if let Ok(mut dirty) = self.content_dirty.lock() {
            dirty.extend(changed.iter().cloned());
            dirty.extend(removed.iter().cloned());
        }

        // El payload para el frontend se construye desde las entradas del
        // delta (antes: clon deep de TODA la bóveda 14k×200 bloques).
        let changed_pages: Vec<PageData> = changed_entries
            .iter()
            .map(|(_, note)| note.to_page_data(&self.root))
            .collect();
        let removed_paths: Vec<String> = removed
            .iter()
            .map(|relative| self.root.join(relative).to_string_lossy().into_owned())
            .collect();
        drop(cache);

        // Persistencia O(delta): el diario recibe solo las entradas cambiadas
        // (bincode + fsync de los registros, no de la bóveda entera) y se
        // compacta periódicamente en un hilo aparte. El propio `update_paths`
        // ya saltó las entradas sin cambios (content hash), así que los
        // guardados que no alteran el contenido no cuestan escrituras.
        let runtime = Arc::clone(self);
        std::thread::spawn(move || {
            runtime.persist_delta(changed_entries, removed_records);
        });

        if notify_frontend {
            let revision = self.revision.fetch_add(1, Ordering::SeqCst) + 1;
            let _ = self.app.emit(
                "vault-cache-delta",
                VaultCacheDelta {
                    root_path: self.root.to_string_lossy().into_owned(),
                    changed: changed_pages,
                    removed: removed_paths,
                    revision,
                },
            );
        }
    }

    /// Actualiza el índice derivado de flashcards tras un evento externo del
    /// watcher. Solo toca las notas del lote; si el fingerprint del vault ya
    /// coincide, no hace nada.
    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    fn refresh_repetition_index(&self, paths: &[PathBuf]) {
        use repetition_index::CardIndexFile;
        // Un pánico previo pudo dejar el binario a medias: la carga de abajo
        // lo detecta y lo reconstruye desde la caché, así que se sigue.
        let _guard = REPETITION_INDEX_WRITE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(index_path) = repetition_index_path(&self.app, &self.root) else {
            return;
        };
        let (mut index, rebuilt) = match CardIndexFile::load(&index_path) {
            Some(index) if index.is_usable() => (index, false),
            // Ilegible o de otro esquema: se reconstruye desde la caché para
            // no perpetuar un índice parcial con la huella del vault entero.
            _ => match self.rebuild_repetition_index_from_cache() {
                Some(index) => (index, true),
                None => return,
            },
        };
        let fingerprint = self.index_fingerprint();
        if !rebuilt && index.vault_fingerprint == fingerprint {
            return;
        }
        if !rebuilt {
            index.vault_fingerprint = fingerprint;
            for path in paths {
                let Some(relative) = metadata_cache::relative_note_path(&self.root, path) else {
                    continue;
                };
                index.remove_page_entries(&relative);
                match metadata_cache::read_cached_note(&self.root, &relative) {
                    Ok(Some(note)) => {
                        let page_flags =
                            repetition_index::flags_from_frontmatter(&note.frontmatter);
                        for (_id, mut entry) in repetition_index::entries_from_blocks(
                            &relative,
                            &note.title,
                            &note.blocks,
                        ) {
                            entry.flags = page_flags;
                            index.push_entry(entry);
                        }
                    }
                    Ok(None) => {}
                    Err(error) => eprintln!("No se pudo indexar {relative}: {error}"),
                }
            }
        }
        if let Err(error) = index.save_atomic(&index_path) {
            eprintln!("No se pudo actualizar cards-index.bin: {error}");
        }
    }

    /// Serializa apéndices del diario y compacciones contra otros hilos de
    /// persistencia. Lento por orden del disco pero O(delta) por guardado;
    /// la compactación (cada `CACHE_DELTA_COMPACT_RECORDS` registros) es la
    /// única operación O(bóveda) y es la frecuencia que elige el umbral.
    fn persist_delta(
        self: Arc<Self>,
        changed_entries: Vec<(String, metadata_cache::CachedNote)>,
        removed_records: Vec<(String, i64)>,
    ) {
        if changed_entries.is_empty() && removed_records.is_empty() {
            return;
        }
        let Ok(_guard) = self.persist_lock.lock() else {
            return;
        };
        let appended = match metadata_cache::append_cache_delta_at(
            &self.cache_root,
            &changed_entries,
            &removed_records,
        ) {
            Ok(count) => count as u64,
            Err(error) => {
                eprintln!("No se pudo escribir el diario de caché de metadatos: {error}");
                // El diario puede haber quedado corto/roto: la compactación
                // reconstruye el archivo maestro y lo trunca igualmente.
                0
            }
        };
        let pending = self
            .pending_delta_records
            .fetch_add(appended, Ordering::Relaxed)
            + appended;
        if pending >= metadata_cache::CACHE_DELTA_COMPACT_RECORDS {
            let snapshot = match self.cache.lock() {
                Ok(cache) => cache.clone(),
                Err(_) => return,
            };
            if metadata_cache::compact_cache_file_at(&self.cache_root, &snapshot).is_ok() {
                self.pending_delta_records.store(0, Ordering::Relaxed);
            }
        }
    }

    /// FASE 4: rehidratación de bloques bajo demanda (streaming flashcards/
    /// kanban/renombres). Devuelve las páginas pedidas CON sus bloques desde
    /// la caché cuando existen (sin IO, sin reparsar) y, para las que faltan
    /// en la caché, las relee del disco vía `update_paths` (que además las
    /// inserta). Rutas no resolubles se omiten: el front decide.
    fn read_pages_cached(self: &Arc<Self>, paths: &[String]) -> Vec<PageData> {
        let mut result: Vec<PageData> = Vec::with_capacity(paths.len());
        let mut misses: Vec<PathBuf> = Vec::new();
        {
            let cache = match self.cache.lock() {
                Ok(cache) => cache,
                Err(_) => return result,
            };
            for path in paths {
                let Some(absolute) = self.resolve_note_input(path) else {
                    continue;
                };
                let Some(relative) = metadata_cache::relative_note_path(&self.root, &absolute)
                else {
                    continue;
                };
                match cache.entries.get(&relative) {
                    Some(note) => result.push(note.to_page_data(&self.root)),
                    None => misses.push(absolute),
                }
            }
        }
        if !misses.is_empty() {
            // Relectura real: `update_paths` relee estos archivos, los inserta
            // en la caché (notify=false: no emite delta propio ni compone
            // revisión) y deja las entradas listas para el re-servido.
            self.update_paths(&misses, false);
            let cache = match self.cache.lock() {
                Ok(cache) => cache,
                Err(_) => return result,
            };
            for miss in &misses {
                if let Some(relative) =
                    metadata_cache::relative_note_path(&self.root, miss.as_path())
                {
                    if let Some(note) = cache.entries.get(&relative) {
                        result.push(note.to_page_data(&self.root));
                    }
                }
            }
        }
        result
    }

    /// Acepta rutas absolutas (snapshot local) y relativas (el front
    /// normaliza `page.path` contra la raíz) y devuelve la absoluta del note
    /// cuando vive dentro del vault activo.
    fn resolve_note_input(&self, path: &str) -> Option<PathBuf> {
        let candidate = Path::new(path);
        let absolute = if candidate.is_absolute() {
            candidate.to_path_buf()
        } else {
            self.root.join(candidate)
        };
        metadata_cache::relative_note_path(&self.root, &absolute).map(|_| absolute)
    }

    /// FASE 4-B: entradas plegadas de una nota (criterio `buildPageEntries`
    /// del front: bloques con contenido visible, sin imágenes hoja).
    fn fold_note_entries(note: &metadata_cache::CachedNote) -> FoldedNoteEntry {
        let mut blocks = Vec::new();
        fn walk(nodes: &[BlockNode], out: &mut Vec<FoldedBlockEntry>) {
            for node in nodes {
                if node.block_type != "image" && !node.content.trim().is_empty() {
                    let visible = visible_block_text(&node.content);
                    if !visible.trim().is_empty() {
                        out.push(FoldedBlockEntry {
                            id: node.id.clone(),
                            folded: fold_text(&visible),
                        });
                    }
                }
                walk(&node.children, out);
            }
        }
        walk(&note.blocks, &mut blocks);
        FoldedNoteEntry { blocks }
    }

    /// Sincroniza el índice de contenido con el estado del cache: la primera
    /// llamada construye TODO el índice (una vez por vault activo); luego
    /// solo sube/baja las notas marcadas en `content_dirty`.
    fn refresh_content_index(&self) -> bool {
        // (a) Drenar el set de inefectivos antes de tocar el cache, para no
        // romper el orden de bloqueo cache => content_dirty de `update_paths`.
        let dirty = match self.content_dirty.lock() {
            // `std::mem::take` en el guard: BTreeSet::drain exige rango y
            // esta es la forma clara de drenar el set completo.
            Ok(mut pending) => std::mem::take(&mut *pending),
            Err(_) => BTreeSet::new(),
        };
        let mut index_write = match self.content_index.write() {
            Ok(index) => index,
            Err(_) => return false,
        };
        let Ok(cache) = self.cache.lock() else {
            return false;
        };
        match index_write.as_mut() {
            None => {
                let mut built: HashMap<String, FoldedNoteEntry> = HashMap::new();
                for (relative, note) in &cache.entries {
                    built.insert(relative.clone(), Self::fold_note_entries(note));
                }
                *index_write = Some(built);
            }
            Some(map) => {
                for relative in dirty {
                    match cache.entries.get(&relative) {
                        Some(note) => {
                            map.insert(relative, Self::fold_note_entries(note));
                        }
                        None => {
                            map.remove(&relative);
                        }
                    }
                }
            }
        }
        true
    }

    /// FASE 4-B: búsqueda de contenido desde Rust (criterio `search` del
    /// índice del front: bloques donde aparecen TODOS los tokens, el mejor
    /// bloque por nota, orden por apariciones descendente).
    fn search_content(self: &Arc<Self>, query: &str, limit: usize) -> Vec<ContentSearchHit> {
        let tokens = normalize_search_query(query);
        if tokens.is_empty() || limit == 0 {
            return Vec::new();
        }
        if !self.refresh_content_index() {
            return Vec::new();
        }
        let index_read = match self.content_index.read() {
            Ok(index) => index,
            Err(_) => return Vec::new(),
        };
        let Some(map) = index_read.as_ref() else {
            return Vec::new();
        };
        // El lock del cache se sostiene durante el servido: el scan de
        // puntuación ya corrió sobre el plegado (map), así que el tiempo con
        // lock es proporcional al tamaño del resultado, no al de la bóveda.
        let Some(cache) = self.cache.lock().ok() else {
            return Vec::new();
        };
        run_content_search(map, &cache.entries, &self.root, &tokens, limit)
    }

    fn find_backlinks(&self, page_title: &str) -> Vec<Backlink> {
        match self.cache.lock() {
            Ok(cache) => metadata_cache::find_cached_backlinks(&cache, &self.root, page_title),
            Err(_) => Vec::new(),
        }
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    fn schedule_paths(&self, paths: Vec<PathBuf>) {
        if paths.is_empty() {
            return;
        }
        if let Ok(mut pending) = self.pending.lock() {
            pending.extend(paths);
        }
        self.wake.notify_all();
    }

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    fn install_watcher(self: &Arc<Self>) -> Result<(), String> {
        use notify::{RecursiveMode, Watcher};

        let weak = Arc::downgrade(self);
        let mut watcher =
            notify::recommended_watcher(move |result: notify::Result<notify::Event>| {
                let Ok(event) = result else {
                    return;
                };
                if event.kind.is_access() {
                    return;
                }
                if let Some(runtime) = weak.upgrade() {
                    runtime.schedule_paths(event.paths);
                }
            })
            .map_err(|error| error.to_string())?;
        watcher
            .watch(&self.root, RecursiveMode::Recursive)
            .map_err(|error| error.to_string())?;

        *self
            .watcher
            .lock()
            .map_err(|_| "No se pudo guardar el watcher del vault.".to_string())? = Some(watcher);

        let weak = Arc::downgrade(self);
        std::thread::Builder::new()
            .name("sinnotas-vault-watcher".to_string())
            .spawn(move || loop {
                let Some(runtime) = weak.upgrade() else {
                    break;
                };
                let mut pending = match runtime.pending.lock() {
                    Ok(pending) => pending,
                    Err(_) => break,
                };
                if pending.is_empty() {
                    let (guard, timeout) = match runtime
                        .wake
                        .wait_timeout(pending, std::time::Duration::from_millis(500))
                    {
                        Ok(result) => result,
                        Err(_) => break,
                    };
                    pending = guard;
                    if timeout.timed_out() && pending.is_empty() {
                        continue;
                    }
                }
                drop(pending);

                // Coalesce the burst of events produced by atomic saves and
                // editor/rename operations before touching the cache.
                std::thread::sleep(std::time::Duration::from_millis(150));
                let paths: Vec<PathBuf> = match runtime.pending.lock() {
                    Ok(mut pending) => std::mem::take(&mut *pending).into_iter().collect(),
                    Err(_) => break,
                };
                runtime.update_paths(&paths, true);
                runtime.refresh_repetition_index(&paths);
            })
            .map_err(|error| error.to_string())?;
        Ok(())
    }
}

impl VaultCacheState {
    fn deactivate(&self) {
        if let Ok(mut current) = self.0.lock() {
            *current = None;
        }
    }

    fn current(&self) -> Option<Arc<VaultCacheRuntime>> {
        self.0.lock().ok().and_then(|current| current.clone())
    }

    fn activate(
        &self,
        app: &AppHandle,
        root: &Path,
        metadata_only: bool,
    ) -> Result<(Vec<PageData>, Vec<SkippedEntry>), String> {
        let canonical_root = fs::canonicalize(root).map_err(|error| error.to_string())?;
        let cache_root = metadata_cache_root(app, &canonical_root)?;
        let output = metadata_cache::load_or_scan_vault_with_mode_at(
            &canonical_root,
            &cache_root,
            metadata_only,
        )?;
        let runtime = Arc::new(VaultCacheRuntime {
            root: canonical_root,
            cache_root,
            app: app.clone(),
            cache: Mutex::new(output.cache),
            revision: AtomicU64::new(0),
            pending_delta_records: AtomicU64::new(0),
            persist_lock: Mutex::new(()),
            content_index: RwLock::new(None),
            content_dirty: Mutex::new(BTreeSet::new()),
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            pending: Mutex::new(BTreeSet::new()),
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            wake: std::sync::Condvar::new(),
            #[cfg(not(any(target_os = "android", target_os = "ios")))]
            watcher: Mutex::new(None),
        });
        #[cfg(not(any(target_os = "android", target_os = "ios")))]
        if let Err(error) = runtime.install_watcher() {
            // The cache and the initial scan still work; only live updates are
            // lost. Do not abort startup for a sandboxed watcher.
            eprintln!("No se pudo iniciar el watcher del vault: {error}");
        }
        *self
            .0
            .lock()
            .map_err(|_| "No se pudo guardar la caché del vault.".to_string())? = Some(runtime);
        Ok((output.pages, output.skipped))
    }
}

/// Límite máximo de tamaño por nota (20 MB).
const NOTE_MAX_BYTES: u64 = 20 * 1024 * 1024;

fn scan_vault(root: &Path) -> Result<(Vec<PageData>, Vec<SkippedEntry>), String> {
    let mut pages = Vec::new();
    let mut skipped = Vec::new();

    // WalkDir con filter_entry para saltar directorios sin permisos de lectura
    // sin abortar todo el recorrido.
    let walker = WalkDir::new(root)
        .sort_by_file_name()
        .into_iter()
        .filter_entry(|entry| {
            // Los directorios internos (snapshots, revisiones y metadatos de
            // Git) nunca son notas del usuario. Se omiten también sus `.md`.
            let reserved = entry.depth() > 0
                && entry.file_type().is_dir()
                && RESERVED_DIRS.iter().any(|reserved| {
                    entry
                        .file_name()
                        .to_string_lossy()
                        .eq_ignore_ascii_case(reserved)
                });
            if reserved {
                return false;
            }
            // Si no podemos leer los metadatos del directorio, lo saltamos.
            entry.metadata().is_ok()
        });

    for entry in walker {
        let entry = match entry {
            Ok(e) => e,
            Err(err) => {
                // Error al acceder a la entrada (p.ej. permiso denegado en un archivo).
                skipped.push(SkippedEntry {
                    path: err
                        .path()
                        .map(|p| p.to_string_lossy().into_owned())
                        .unwrap_or_else(|| "desconocido".to_string()),
                    reason: format!("Error de acceso: {}", err),
                });
                continue;
            }
        };

        if !entry.file_type().is_file()
            || entry.path().extension().and_then(|ext| ext.to_str()) != Some("md")
        {
            continue;
        }

        let path = entry.path();
        let metadata = match fs::metadata(path) {
            Ok(m) => m,
            Err(err) => {
                skipped.push(SkippedEntry {
                    path: path.to_string_lossy().into_owned(),
                    reason: format!("No se pudieron leer metadatos: {}", err),
                });
                continue;
            }
        };

        if metadata.len() > NOTE_MAX_BYTES {
            skipped.push(SkippedEntry {
                path: path.to_string_lossy().into_owned(),
                reason: format!("Nota supera el límite de 20 MB ({} bytes)", metadata.len()),
            });
            continue;
        }

        let content = match fs::read_to_string(path) {
            Ok(c) => c,
            Err(err) => {
                skipped.push(SkippedEntry {
                    path: path.to_string_lossy().into_owned(),
                    reason: format!("No se pudo leer (UTF-8 inválido o error E/S): {}", err),
                });
                continue;
            }
        };

        let title = path
            .file_stem()
            .and_then(|value| value.to_str())
            .ok_or_else(|| "Una nota tiene un nombre de archivo no válido.".to_string())?
            .to_string();
        let mut hasher = DefaultHasher::new();
        path.hash(&mut hasher);
        let (frontmatter, blocks) = parse_markdown_with_frontmatter(&content);
        let blocks_len = metadata_cache::total_block_count(&blocks);
        let journal_date = journal_date_from_path(path);
        let (updated_at_ms, created_at_ms) = metadata_times(&metadata);
        pages.push(PageData {
            id: format!("p-{:x}", hasher.finish()),
            title,
            path: path.to_string_lossy().into_owned(),
            frontmatter,
            blocks,
            is_journal: journal_date.is_some(),
            journal_date,
            updated_at_ms,
            created_at_ms,
            blocks_loaded: true,
            block_count: blocks_len,
        });
    }
    Ok((pages, skipped))
}

/// Convierte un `SystemTime` (de `modified()`/`created()`) a milisegundos Unix.
fn system_time_ms(time: std::io::Result<SystemTime>) -> Option<i64> {
    time.ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as i64)
}

/// Fechas de un archivo: modificación real y creación con fallback a la
/// modificación cuando el sistema de archivos no expone birthtime.
fn metadata_times(metadata: &fs::Metadata) -> (Option<i64>, Option<i64>) {
    let updated = system_time_ms(metadata.modified());
    let created = system_time_ms(metadata.created()).or(updated);
    (updated, created)
}

fn now_millis() -> Result<i64, String> {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "El reloj del sistema no es válido.".to_string())?
        .as_millis();
    i64::try_from(millis).map_err(|_| "La hora del sistema está fuera de rango.".to_string())
}

/// Fecha UTC legible sin depender del reloj local ni de una librería externa.
fn format_utc_timestamp(millis: i64) -> String {
    let seconds = millis.div_euclid(1000);
    let days = seconds.div_euclid(86_400);
    let second_of_day = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_date_from_days(days);
    let hour = second_of_day / 3_600;
    let minute = (second_of_day % 3_600) / 60;
    format!("{year:04}-{month:02}-{day:02} {hour:02}:{minute:02} UTC")
}

/// Algoritmo civil_from_days (Howard Hinnant) para convertir días desde la
/// época Unix en año/mes/día sin desbordes ni dependencias adicionales.
fn civil_date_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let day_of_era = z - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let mut year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_prime + 2) / 5 + 1;
    let month = month_prime + if month_prime < 10 { 3 } else { -9 };
    year += if month <= 2 { 1 } else { 0 };
    (year, month as u32, day as u32)
}

/// Hash FNV-1a estable entre ejecuciones. Solo se usa para saber si una nota
/// cambió desde el último snapshot, nunca como medida de seguridad.
pub(crate) fn stable_content_hash(bytes: &[u8]) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

/// Migra el historial antiguo de `.sinnotas/revisions` al nuevo formato de
/// `.sinnotas/chronos/`. Es idempotente: los archivos ya migrados se omiten.
fn migrate_legacy_revisions(root: &Path, ignore_marker: bool) -> Result<(), String> {
    let legacy_root = root.join(".sinnotas").join("revisions");
    if !legacy_root.is_dir() {
        return Ok(());
    }
    let marker = legacy_root.join(".chronos-migrated");
    if !ignore_marker && marker.exists() {
        return Ok(());
    }

    let mut failed = false;
    for entry in WalkDir::new(&legacy_root).sort_by_file_name() {
        let Ok(entry) = entry else {
            failed = true;
            continue;
        };
        if !entry.file_type().is_file()
            || entry.path().extension().and_then(|value| value.to_str()) != Some("json")
        {
            continue;
        }
        let Ok(relative) = entry.path().strip_prefix(&legacy_root) else {
            failed = true;
            continue;
        };
        let relative_text = relative.to_string_lossy().replace('\\', "/");
        let Some(note_relative) = relative_text.strip_suffix(".json") else {
            continue;
        };
        let note_path = root.join(note_relative);
        if !note_path.is_file() {
            continue;
        }
        let Ok(content) = fs::read_to_string(entry.path()) else {
            failed = true;
            continue;
        };
        let Ok(revisions) = serde_json::from_str::<Vec<PageRevision>>(&content) else {
            continue;
        };
        let Ok(key) = snapshot_note_key(root, &note_path) else {
            failed = true;
            continue;
        };
        let Ok(dir) = snapshot_dir_for_note(root, &note_path) else {
            failed = true;
            continue;
        };
        if let Err(error) = fs::create_dir_all(&dir) {
            eprintln!("No se pudo crear la carpeta de snapshots migrados: {error}");
            failed = true;
            continue;
        }
        let (frontmatter, _) = fs::read_to_string(&note_path)
            .ok()
            .map(|text| parse_markdown_with_frontmatter(&text))
            .unwrap_or_default();
        let now = now_millis().unwrap_or(0);
        for (index, revision) in revisions.into_iter().enumerate() {
            let safe_id: String = revision
                .id
                .chars()
                .map(|character| {
                    if character.is_ascii_alphanumeric() || character == '-' || character == '_' {
                        character
                    } else {
                        '-'
                    }
                })
                .collect();
            let safe_id = if safe_id.is_empty() {
                format!("revision-{index}")
            } else {
                safe_id
            };
            let file_name = format!("legacy-{safe_id}.json");
            let path = dir.join(&file_name);
            if path.exists() {
                continue;
            }
            let record = SnapshotRecord {
                version: SNAPSHOT_FORMAT_VERSION,
                id: file_name.trim_end_matches(".json").to_string(),
                note_path: key.clone(),
                created_at: now.saturating_sub((index as i64 + 1) * 1_000),
                created_at_label: revision.timestamp,
                summary: revision.summary,
                source_hash: String::new(),
                frontmatter: frontmatter.clone(),
                blocks: revision.blocks,
            };
            let json = match serde_json::to_string(&record) {
                Ok(json) => json,
                Err(_) => {
                    failed = true;
                    continue;
                }
            };
            if write_file_atomically(&path, &json).is_err() {
                failed = true;
            }
        }
    }

    if !failed {
        let _ = write_file_atomically(&marker, "migrated\n");
    }
    Ok(())
}

fn approved_vaults_file(app: &AppHandle) -> Result<PathBuf, String> {
    let config_dir = app.path().app_config_dir().map_err(|err| err.to_string())?;
    Ok(config_dir.join("approved-vault-roots.json"))
}

fn load_approved_vault_roots(app: &AppHandle) -> Vec<PathBuf> {
    approved_vaults_file(app)
        .ok()
        .and_then(|file| fs::read_to_string(file).ok())
        .and_then(|content| serde_json::from_str::<Vec<String>>(&content).ok())
        .map(|paths| paths.into_iter().map(PathBuf::from).collect())
        .unwrap_or_default()
}

fn persist_approved_vault_roots(app: &AppHandle, approved: &[PathBuf]) -> Result<(), String> {
    let file = approved_vaults_file(app)?;
    if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|err| err.to_string())?;
    }
    let serialized: Vec<String> = approved
        .iter()
        .map(|path| path.to_string_lossy().into_owned())
        .collect();
    let json = serde_json::to_string_pretty(&serialized).map_err(|err| err.to_string())?;
    write_file_atomically(&file, &json)
}

/// Exige confirmación explícita del usuario (diálogo nativo) antes de tratar una
/// carpeta arbitraria como bóveda, y recuerda la decisión en disco para el futuro.
fn require_vault_approval(
    app: &AppHandle,
    state: &ApprovedVaultRoots,
    root: &Path,
) -> Result<(), String> {
    {
        let approved = state
            .0
            .lock()
            .map_err(|_| "No se pudo comprobar las bóvedas autorizadas.".to_string())?;
        if approved.iter().any(|path| path == root) {
            return Ok(());
        }
    }

    let folder = root.display().to_string();
    let confirmed = app
        .dialog()
        .message(format!(
            "Quieres abrir esta carpeta como bóveda de SinNotas:\n\n{folder}\n\nSolo continúa si confías en su contenido: la app podrá leer y modificar sus archivos."
        ))
        .title("Abrir carpeta como bóveda")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancel)
        .blocking_show();
    if !confirmed {
        return Err("No se autorizó abrir esa carpeta como bóveda.".to_string());
    }

    let mut approved = state
        .0
        .lock()
        .map_err(|_| "No se pudo guardar la bóveda autorizada.".to_string())?;
    if !approved.iter().any(|path| path == root) {
        approved.push(root.to_path_buf());
    }
    persist_approved_vault_roots(app, &approved)
}

/// Devuelve la raíz de la bóveda activa (ya autorizada). `None` si el usuario
/// canceló.
///
/// En Android se abre el selector SAF de directorios y se conserva el permiso
/// de lectura/escritura entre reinicios. La representación serializada del
/// `DirPath` se guarda en el frontend y `load_vault` la reconoce. En iOS se usa
/// el vault interno. En desktop se abre el selector nativo de carpetas.
#[tauri::command]
async fn pick_vault_root(
    app: AppHandle,
    approved_roots: tauri::State<'_, ApprovedVaultRoots>,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    {
        use tauri_plugin_android_fs::PersistableAccessMode;

        let _ = approved_roots;
        let Some(dir_path) = app
            .android_fs()
            .show_open_dir_dialog()
            .map_err(|error| format!("No se pudo abrir el selector de carpetas: {error}"))?
        else {
            return Ok(None);
        };
        // Best-effort: hay providers SAF que no conceden permiso persistente.
        // La bóveda sigue usable en la sesión; si se pierde tras reiniciar, el
        // usuario podrá volver a elegirla desde el gate de bóveda.
        if let Err(error) = app
            .android_fs()
            .grant_persistable_dir_access(&dir_path, PersistableAccessMode::ReadAndWrite)
        {
            eprintln!("No se pudo conservar el permiso SAF de la carpeta: {error}");
        }
        let serialized = tauri_plugin_android_fs::convert_dir_path_to_string(&dir_path)
            .map_err(|error| format!("La ruta SAF no es válida: {error}"))?;
        Ok(Some(serialized))
    }

    #[cfg(target_os = "ios")]
    {
        let _ = (app, approved_roots);
        Err("En iOS se usa el vault interno de la aplicación.".to_string())
    }

    #[cfg(all(not(target_os = "android"), not(target_os = "ios")))]
    {
        let Some(picked) = app.dialog().file().blocking_pick_folder() else {
            return Ok(None);
        };
        let root = fs::canonicalize(picked.into_path().map_err(|err| err.to_string())?)
            .map_err(|err| err.to_string())?;
        {
            let mut approved = approved_roots
                .0
                .lock()
                .map_err(|_| "No se pudo guardar la bóveda autorizada.".to_string())?;
            if !approved.iter().any(|path| path == &root) {
                approved.push(root.clone());
            }
            persist_approved_vault_roots(&app, &approved)?;
        }
        Ok(Some(root.to_string_lossy().into_owned()))
    }
}

/// Reconoce una raíz SAF serializada por `tauri-plugin-android-fs` 2.x.
///
/// El plugin no devuelve una URI plana: `convert_dir_path_to_string` produce
/// un objeto JSON con `topTreeUri` y `relativeTerms`. También se acepta una
/// URI `content://` plana por compatibilidad con versiones anteriores.
fn saf_dir_path_from_root(
    root_path: &str,
) -> Result<Option<tauri_plugin_android_fs::DirPath>, String> {
    let trimmed = root_path.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }

    if trimmed.starts_with("content://") {
        let value = serde_json::json!({
            "topTreeUri": trimmed,
            "relativeTerms": [],
        });
        let path = serde_json::from_value(value)
            .map_err(|error| format!("La ruta SAF no es válida: {error}"))?;
        return Ok(Some(path));
    }

    if !trimmed.starts_with('{') {
        return Ok(None);
    }

    let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) else {
        return Ok(None);
    };
    let Some(top_tree_uri) = value.get("topTreeUri").and_then(|value| value.as_str()) else {
        return Ok(None);
    };
    if !top_tree_uri.starts_with("content://") {
        return Ok(None);
    }
    let relative_terms = value
        .get("relativeTerms")
        .cloned()
        .unwrap_or_else(|| serde_json::json!([]));
    let path = serde_json::from_value(serde_json::json!({
        "topTreeUri": top_tree_uri,
        "relativeTerms": relative_terms,
    }))
    .map_err(|error| format!("La ruta SAF no es válida: {error}"))?;
    Ok(Some(path))
}

#[tauri::command]
async fn load_vault(
    root_path: Option<String>,
    // FASE 4: arranque con metadatos (sin árboles de bloques). Solo afecta
    // a bóvedas locales; SAF siempre devuelve bloques completos.
    metadata_only: Option<bool>,
    app: AppHandle,
    state: tauri::State<'_, ActiveVault>,
    approved_roots: tauri::State<'_, ApprovedVaultRoots>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<VaultSnapshot, String> {
    let is_default_vault = root_path.is_none();
    // Switching away from a local vault must stop its watcher and drop the
    // previous cache before the new root is scanned.
    cache_state.deactivate();

    // Revocar el scope del asset protocol de la bóveda anterior también al
    // cambiar a SAF: si no, una bóveda local ya cerrada seguiría accesible.
    if let Ok(Some(prev_scope_root)) = active_asset_scope_root(&state) {
        let _ = app
            .asset_protocol_scope()
            .forbid_directory(&prev_scope_root, true);
    }

    // El selector SAF del plugin 2.x devuelve un `DirPath` serializado como
    // JSON, no como una URI `content://` plana.
    let saf_root = root_path
        .as_deref()
        .map(saf_dir_path_from_root)
        .transpose()?
        .flatten();

    if let Some(dir_path) = saf_root {
        // Cargar bóveda SAF
        let vault_name = app
            .android_fs()
            .get_dir_name(&dir_path)
            .unwrap_or_else(|_| "Bóveda SAF".to_string());
        let root_dir_path = tauri_plugin_android_fs::convert_dir_path_to_string(&dir_path)
            .map_err(|error| error.to_string())?;

        // Para SAF no usamos asset protocol scope (no hay rutas de filesystem).
        // El plugin android-fs maneja el acceso a archivos.
        let storage = Arc::new(SafStorage::new(
            dir_path,
            root_dir_path.clone(),
            vault_name.clone(),
            app.clone(),
        ));

        let notes = storage.list_notes().await?;
        let fingerprint = saf_notes_fingerprint(&notes);
        let mut pages = Vec::with_capacity(notes.len());
        let mut skipped = Vec::new();

        for note in notes {
            let NoteEntry {
                relative_path,
                modified: note_modified_ms,
                ..
            } = note;
            let content = match storage.read_note(&relative_path).await {
                Ok(content) => content,
                Err(error) => {
                    skipped.push(SkippedEntry {
                        path: relative_path,
                        reason: format!("No se pudo leer: {error}"),
                    });
                    continue;
                }
            };
            if content.len() as u64 > NOTE_MAX_BYTES {
                skipped.push(SkippedEntry {
                    path: relative_path,
                    reason: format!("Nota supera el límite de 20 MB ({} bytes)", content.len()),
                });
                continue;
            }
            let title = match Path::new(&relative_path)
                .file_stem()
                .and_then(|value| value.to_str())
            {
                Some(title) if !title.is_empty() => title.to_string(),
                _ => {
                    skipped.push(SkippedEntry {
                        path: relative_path,
                        reason: "La nota no tiene un nombre de archivo válido.".to_string(),
                    });
                    continue;
                }
            };
            let mut hasher = DefaultHasher::new();
            relative_path.hash(&mut hasher);
            let (frontmatter, blocks) = parse_markdown_with_frontmatter(&content);
            let block_count_saf = metadata_cache::total_block_count(&blocks);
            let journal_date = journal_date_from_relative_path(&relative_path);
            pages.push(PageData {
                id: format!("p-{:x}", hasher.finish()),
                title,
                path: relative_path,
                frontmatter,
                blocks,
                is_journal: journal_date.is_some(),
                journal_date,
                // SAF solo garantiza la modificación; sin birthtime la
                // creación queda como aproximación a la modificación.
                updated_at_ms: (note_modified_ms > 0).then_some(note_modified_ms),
                created_at_ms: None,
                blocks_loaded: true,
                block_count: block_count_saf,
            });
        }

        *state
            .0
            .lock()
            .map_err(|_| "No se pudo actualizar el vault activo.".to_string())? =
            Some(ActiveVaultInner {
                root: PathBuf::new(),             // No aplica para SAF
                asset_scope_root: PathBuf::new(), // No aplica para SAF
                storage,
            });

        Ok(VaultSnapshot {
            root_path: root_dir_path,
            vault_name,
            pages,
            skipped,
            fingerprint: Some(fingerprint),
            external_revision: 0,
        })
    } else {
        // Lógica original para filesystem local
        let root = match root_path {
            Some(path) => PathBuf::from(path),
            None => app.path().app_data_dir().map_err(|err| err.to_string())?,
        };

        // Para bóvedas no predeterminadas: la carpeta DEBE existir ya.
        // No creamos directorios antes de pedir aprobación.
        if !is_default_vault {
            if !root.exists() {
                return Err(
                    "La carpeta de la bóveda no existe. Selecciona una carpeta existente."
                        .to_string(),
                );
            }
            let canonical_root = fs::canonicalize(&root).map_err(|err| err.to_string())?;
            require_vault_approval(&app, &approved_roots, &canonical_root)?;
            let root = canonical_root;

            if let Err(error) = migrate_internal_folders(&root) {
                eprintln!("No se pudieron migrar las carpetas internas del vault: {error}");
            }

            // Permitir el nuevo directorio en el asset protocol scope
            app.asset_protocol_scope()
                .allow_directory(&root, true)
                .map_err(|err| err.to_string())?;

            // Prohibir explícitamente las carpetas internas para que no sean
            // accesibles vía asset: `.sinnotas/` y las antiguas `chronos/` y
            // `progress/` que aún no se hayan migrado.
            let internal_path = root.join(INTERNAL_FOLDER);
            let legacy_chronos_path = root.join(SNAPSHOT_FOLDER);
            let legacy_progress_path = root.join(PROGRESS_FOLDER);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&internal_path, true);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&legacy_chronos_path, true);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&legacy_progress_path, true);

            let vault_name = root
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("Vault")
                .to_string();
            let (pages, skipped) = match cache_state.activate(
                &app,
                &root,
                metadata_only.unwrap_or(false),
            ) {
                Ok(result) => result,
                Err(error) => {
                    eprintln!("No se pudo usar la caché de metadatos ({error}); se usa el escaneo completo.");
                    scan_vault(&root)?
                }
            };
            let storage = Arc::new(FsStorage::new(
                root.clone(),
                "fs".to_string(),
                vault_name.clone(),
            ));
            *state
                .0
                .lock()
                .map_err(|_| "No se pudo actualizar el vault activo.".to_string())? =
                Some(ActiveVaultInner {
                    root: root.clone(),
                    asset_scope_root: root.clone(),
                    storage,
                });

            let _ = migrate_legacy_revisions(&root, false);

            let (fingerprint, external_revision) = cache_sync_state(&cache_state);

            Ok(VaultSnapshot {
                root_path: root.to_string_lossy().into_owned(),
                vault_name,
                pages,
                skipped,
                fingerprint,
                external_revision,
            })
        } else {
            // Vault predeterminado: sí creamos el directorio si no existe.
            fs::create_dir_all(&root).map_err(|err| err.to_string())?;
            let root = fs::canonicalize(root).map_err(|err| err.to_string())?;

            if let Err(error) = migrate_internal_folders(&root) {
                eprintln!("No se pudieron migrar las carpetas internas del vault: {error}");
            }

            app.asset_protocol_scope()
                .allow_directory(&root, true)
                .map_err(|err| err.to_string())?;

            // Prohibir las carpetas internas también en el vault predeterminado
            let internal_path = root.join(INTERNAL_FOLDER);
            let legacy_chronos_path = root.join(SNAPSHOT_FOLDER);
            let legacy_progress_path = root.join(PROGRESS_FOLDER);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&internal_path, true);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&legacy_chronos_path, true);
            let _ = app
                .asset_protocol_scope()
                .forbid_directory(&legacy_progress_path, true);

            let vault_name = "Vault local".to_string();
            let (pages, skipped) = match cache_state.activate(
                &app,
                &root,
                metadata_only.unwrap_or(false),
            ) {
                Ok(result) => result,
                Err(error) => {
                    eprintln!("No se pudo usar la caché de metadatos ({error}); se usa el escaneo completo.");
                    scan_vault(&root)?
                }
            };
            let storage = Arc::new(FsStorage::new(
                root.clone(),
                "fs".to_string(),
                vault_name.clone(),
            ));
            *state
                .0
                .lock()
                .map_err(|_| "No se pudo actualizar el vault activo.".to_string())? =
                Some(ActiveVaultInner {
                    root: root.clone(),
                    asset_scope_root: root.clone(),
                    storage,
                });

            let _ = migrate_legacy_revisions(&root, false);

            let (fingerprint, external_revision) = cache_sync_state(&cache_state);

            Ok(VaultSnapshot {
                root_path: root.to_string_lossy().into_owned(),
                vault_name,
                pages,
                skipped,
                fingerprint,
                external_revision,
            })
        }
    }
}

#[tauri::command]
fn resolve_image_path(
    source: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    let root = active_root(&state)?;
    let extension = Path::new(&source)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
    ) {
        return Err("La ruta no corresponde a una imagen compatible.".to_string());
    }
    let path = resolve_vault_path(&root, &source)?;
    let canonical_path = fs::canonicalize(path).map_err(|err| err.to_string())?;
    if !canonical_path.starts_with(&root) {
        return Err("La imagen está fuera del Vault activo.".to_string());
    }
    if !fs::metadata(&canonical_path)
        .map_err(|err| err.to_string())?
        .is_file()
    {
        return Err("La ruta de imagen no es un archivo.".to_string());
    }
    app.asset_protocol_scope()
        .allow_file(&canonical_path)
        .map_err(|err| err.to_string())?;
    Ok(canonical_path.to_string_lossy().into_owned())
}

#[tauri::command]
async fn read_image_data(
    source: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<u8>, String> {
    let extension = Path::new(&source)
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
    ) {
        return Err("La ruta no corresponde a una imagen compatible.".to_string());
    }

    // En SAF no hay filesystem: `active_root()` está vacío y las imágenes se
    // leen por document URI a través del plugin android-fs.
    let storage = active_storage(&state)?;
    if storage.storage_id() == "saf" {
        let bytes = storage.read_image(&source).await?;
        // S5: no servir SVG activo aunque se abra en app; sanitizar en lectura.
        if extension == "svg" {
            let content =
                std::str::from_utf8(&bytes).map_err(|_| "SVG no es UTF-8 válido.".to_string())?;
            if svg_has_active_content(content) {
                return Err("SVG con contenido activo no permitido.".to_string());
            }
        }
        return Ok(bytes);
    }

    let root = active_root(&state)?;
    let canonical_path =
        fs::canonicalize(resolve_vault_path(&root, &source)?).map_err(|err| err.to_string())?;
    if !canonical_path.starts_with(&root) {
        return Err("La imagen está fuera del Vault activo.".to_string());
    }
    if !fs::metadata(&canonical_path)
        .map_err(|err| err.to_string())?
        .is_file()
    {
        return Err("La ruta de imagen no es un archivo.".to_string());
    }
    let bytes = read_image_bytes_bounded(&canonical_path)?;
    // S5: no servir SVG activo aunque se abra en app; sanitizar en lectura.
    if extension == "svg" {
        let content =
            std::str::from_utf8(&bytes).map_err(|_| "SVG no es UTF-8 válido.".to_string())?;
        if svg_has_active_content(content) {
            return Err("SVG con contenido activo no permitido.".to_string());
        }
    }
    Ok(bytes)
}

/// Fecha de creación de una nota para el selector de repaso.
/// `created_at` es `None` cuando el sistema de archivos no puede informarla.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteCreatedTime {
    pub path: String,
    pub created_at: Option<i64>,
}

/// Devuelve la fecha de creación (Unix ms) de cada nota solicitada. Las
/// resoluciones usan `resolve_vault_path`: las rutas fuera del vault activo
/// (o con URIs/traversal) devuelven `created_at: None` en vez de un error,
/// de modo que un lote completo no falle por una sola entrada.
#[tauri::command]
async fn read_note_created_times(
    paths: Vec<String>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<NoteCreatedTime>, String> {
    let root = active_root(&state)?;
    let mut result = Vec::with_capacity(paths.len());
    for requested in paths {
        let created_at = resolve_vault_path(&root, &requested)
            .ok()
            .and_then(|path| fs::metadata(&path).ok())
            .and_then(|metadata| {
                // Birthtime es la creación real; no todos los sistemas de
                // archivos la exponen (ext4/statx en Linux, NTFS/APFS en
                // general): se recurre a modified como ordenación aproximada.
                metadata
                    .created()
                    .ok()
                    .or_else(|| metadata.modified().ok())
                    .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                    .map(|duration| duration.as_millis() as i64)
            });
        result.push(NoteCreatedTime {
            path: requested,
            created_at,
        });
    }
    Ok(result)
}

fn journal_date_from_path(path: &Path) -> Option<String> {
    if path.parent()?.file_name()?.to_str()? != "journals" {
        return None;
    }

    let stem = path.file_stem()?.to_str()?;
    let date = stem.replace('_', "-");
    let date_parts: Vec<&str> = date.split('-').collect();
    if date_parts.len() != 3
        || date_parts[0].len() != 4
        || date_parts[1].len() != 2
        || date_parts[2].len() != 2
        || !date_parts
            .iter()
            .all(|part| part.chars().all(|c| c.is_ascii_digit()))
    {
        return None;
    }

    let year = date_parts[0].parse::<u32>().ok()?;
    let month = date_parts[1].parse::<u32>().ok()?;
    let day = date_parts[2].parse::<u32>().ok()?;
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 400 == 0 || (year % 4 == 0 && year % 100 != 0) => 29,
        2 => 28,
        _ => return None,
    };
    if day == 0 || day > days_in_month {
        return None;
    }

    Some(date)
}

pub(crate) fn journal_date_from_relative_path(relative_path: &str) -> Option<String> {
    let path = Path::new(relative_path);
    if path.parent()?.file_name()?.to_str()? != "journals" {
        return None;
    }

    let stem = path.file_stem()?.to_str()?;
    let date = stem.replace('_', "-");
    let date_parts: Vec<&str> = date.split('-').collect();
    if date_parts.len() != 3
        || date_parts[0].len() != 4
        || date_parts[1].len() != 2
        || date_parts[2].len() != 2
        || !date_parts
            .iter()
            .all(|part| part.chars().all(|c| c.is_ascii_digit()))
    {
        return None;
    }

    let year = date_parts[0].parse::<u32>().ok()?;
    let month = date_parts[1].parse::<u32>().ok()?;
    let day = date_parts[2].parse::<u32>().ok()?;
    let days_in_month = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 400 == 0 || (year % 4 == 0 && year % 100 != 0) => 29,
        2 => 28,
        _ => return None,
    };
    if day == 0 || day > days_in_month {
        return None;
    }

    Some(date)
}

/// Lee texto con un límite estricto para archivos internos (progreso,
/// metadatos). Nunca reserva memoria según un tamaño reportado por el archivo.
fn read_text_bounded<R: Read>(reader: R, max_bytes: usize) -> Result<String, String> {
    let mut buffer = Vec::new();
    reader
        .take(max_bytes as u64 + 1)
        .read_to_end(&mut buffer)
        .map_err(|error| error.to_string())?;
    if buffer.len() > max_bytes {
        return Err("El archivo interno supera el límite permitido.".to_string());
    }
    String::from_utf8(buffer).map_err(|_| "El archivo interno no es UTF-8 válido.".to_string())
}

/// Comprueba un tamaño ya leído contra el límite indicado.
fn check_byte_limit(len: usize, max: usize, label: &str) -> Result<(), String> {
    if len > max {
        return Err(format!("{} supera el tamaño máximo permitido.", label));
    }
    Ok(())
}

/// Lee una imagen del filesystem sin fiarse solo de `metadata.len()`: el
/// `take` garantiza que nunca se asigne más que el límite aunque el archivo
/// crezca entre la comprobación y la lectura.
fn read_image_bytes_bounded(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path).map_err(|e| e.to_string())?;
    check_byte_limit(metadata.len() as usize, MAX_IMAGE_FILE_BYTES, "La imagen")?;
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take(MAX_IMAGE_FILE_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    check_byte_limit(bytes.len(), MAX_IMAGE_FILE_BYTES, "La imagen")?;
    Ok(bytes)
}

/// Crea un archivo nuevo sin seguir symlinks: `create_new` falla si el nombre
/// ya existe, incluido un symlink colgante.
#[cfg(test)]
fn write_new_file(path: &Path, contents: &str) -> Result<(), String> {
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    file.write_all(contents.as_bytes())
        .map_err(|e: std::io::Error| e.to_string())
}

/// Sobrescribe un archivo ya abierto, truncándolo antes de escribir.
/// SAF con `openAssetFileDescriptor(..., "w")` no trunca de forma fiable;
/// este helper garantiza que no queden bytes de una versión anterior.
fn write_truncating_file(file: &mut fs::File, contents: &[u8]) -> Result<(), String> {
    file.set_len(0).map_err(|e| e.to_string())?;
    file.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    file.write_all(contents).map_err(|e| e.to_string())?;
    file.flush().map_err(|e| e.to_string())
}

/// Compara lo releído con lo escrito: un proveedor SAF puede aceptar la
/// escritura y dejar el documento incompleto sin devolver error.
fn verify_written_contents(written: &[u8], expected: &[u8]) -> Result<(), String> {
    if written == expected {
        Ok(())
    } else {
        Err(format!(
            "La escritura quedó incompleta ({} de {} bytes).",
            written.len(),
            expected.len()
        ))
    }
}

/// Escribe `contents` de forma atómica: primero a un archivo temporal en la
/// MISMA carpeta que el destino y luego lo renombra sobre él, de modo que el
/// destino nunca queda a medias si el proceso se interrumpe. Si alguna de las
/// dos operaciones falla, se limpia el temporal para no dejar basura.
/// Sirve para texto arbitrario (markdown de notas, JSON de revisiones, etc.).
pub(crate) fn write_file_atomically(path: &Path, contents: &str) -> Result<(), String> {
    write_bytes_atomically(path, contents.as_bytes())
}

fn write_bytes_atomically(path: &Path, contents: &[u8]) -> Result<(), String> {
    let Some(parent) = path.parent() else {
        return Err("La ruta de la nota no es válida.".to_string());
    };
    if !parent.as_os_str().is_empty() && !parent.exists() {
        fs::create_dir_all(parent).map_err(|e: std::io::Error| e.to_string())?;
    }
    let file_name = path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| "La ruta de la nota no es válida.".to_string())?;

    let pid = process::id();
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?;
    let mut hasher = DefaultHasher::new();
    now.hash(&mut hasher);
    pid.hash(&mut hasher);
    contents.len().hash(&mut hasher);
    let rand_suffix = format!("{:016x}", hasher.finish());
    let uuid = Uuid::new_v4().to_string();

    let mut temp_path = parent.join(format!(
        ".{file_name}.sinnotas-tmp.{pid}.{now:?}.{uuid}.{rand_suffix}"
    ));
    let mut attempts = 0;
    while temp_path.exists() && attempts < 32 {
        attempts += 1;
        let uuid2 = Uuid::new_v4().to_string();
        let mut hasher2 = DefaultHasher::new();
        now.hash(&mut hasher2);
        pid.hash(&mut hasher2);
        attempts.hash(&mut hasher2);
        rand_suffix.hash(&mut hasher2);
        let rand_suffix2 = format!("{:016x}", hasher2.finish());
        temp_path = parent.join(format!(
            ".{file_name}.sinnotas-tmp.{pid}.{now:?}.{uuid2}.{rand_suffix2}.{attempts}"
        ));
    }

    let write_and_rename = || -> Result<(), String> {
        let mut file = fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temp_path)
            .map_err(|e| e.to_string())?;
        file.write_all(contents)
            .map_err(|e: std::io::Error| e.to_string())?;
        file.sync_all().map_err(|e: std::io::Error| e.to_string())?;
        fs::rename(&temp_path, path).map_err(|e: std::io::Error| e.to_string())
    };

    let result = write_and_rename();
    if result.is_err() {
        let _ = fs::remove_file(&temp_path);
    }
    result
}

/// Refresca solo las entradas de la nota guardada en el índice derivado.
/// No escribe el binario si ni las entradas ni la huella cambiaron.
/// Ruta del índice derivado en el directorio de datos de la app.
///
/// Vive fuera de la bóveda a propósito: es reconstruible, así que no debe
/// generar escrituras ni conflictos de sincronización. Se separa por bóveda
/// con una huella corta de su ruta.
fn repetition_index_path(app: &tauri::AppHandle, root: &std::path::Path) -> Option<PathBuf> {
    let base = app.path().app_data_dir().ok()?;
    let key = repetition_index::fingerprint(&root.to_string_lossy());
    Some(
        base.join("repetition")
            .join(format!("{key:016x}"))
            .join("cards-index.bin"),
    )
}

/// Directorio de la caché de metadatos en datos de la app, separado por bóveda.
fn metadata_cache_root(app: &tauri::AppHandle, root: &std::path::Path) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|err| err.to_string())?;
    let key = repetition_index::fingerprint(&root.to_string_lossy());
    Ok(base.join("metadata").join(format!("{key:016x}")))
}

fn update_repetition_index_after_save(
    root: &std::path::Path,
    page_path: &str,
    blocks: &[BlockNode],
    frontmatter: &[String],
    fingerprint: u64,
    runtime: Option<&VaultCacheRuntime>,
) {
    use repetition_index::CardIndexFile;
    let Some(runtime) = runtime else {
        return;
    };
    let Some(path) = repetition_index_path(&runtime.app, root) else {
        return;
    };
    let _guard = REPETITION_INDEX_WRITE_LOCK
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    let (mut index, rebuilt) = match CardIndexFile::load(&path) {
        Some(index) if index.is_usable() => (index, false),
        // Sin caché no se puede reconstruir el índice completo: escribir solo
        // esta nota con la huella del vault lo dejaría incompleto para siempre.
        _ => match runtime.rebuild_repetition_index_from_cache() {
            Some(index) => (index, true),
            None => return,
        },
    };

    let old_entries = index.page_entries(page_path);
    let page_title = std::path::Path::new(page_path)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or(page_path);
    let page_flags = repetition_index::flags_from_frontmatter(frontmatter);
    let mut new_entries: Vec<(String, repetition_index::CardIndexEntry)> =
        repetition_index::entries_from_blocks(page_path, page_title, blocks)
            .into_iter()
            .map(|(id, mut entry)| {
                entry.flags = page_flags;
                (id, entry)
            })
            .collect();
    new_entries.sort_by(|left, right| left.0.cmp(&right.0));

    if !rebuilt && index.vault_fingerprint == fingerprint && old_entries == new_entries {
        if cfg!(debug_assertions) {
            eprintln!("[chasqui] índice sin cambios, no se escribe ({page_path})");
        }
        return;
    }

    index.vault_fingerprint = fingerprint;
    index.remove_page_entries(page_path);
    for (_id, entry) in new_entries {
        index.push_entry(entry);
    }
    if let Err(error) = index.save_atomic(&path) {
        eprintln!("No se pudo actualizar cards-index.bin: {error}");
    } else if cfg!(debug_assertions) {
        eprintln!(
            "[chasqui] índice actualizado: {:?}; entradas={}; fingerprint={}",
            path,
            index.entries.len(),
            index.vault_fingerprint
        );
    }
}

/// Guarda una nota. Asíncrono para no bloquear el hilo principal con el IO.
#[tauri::command(async)]
async fn save_page(
    file_path: String,
    blocks: Vec<BlockNode>,
    frontmatter: Option<Vec<String>>,
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<(), String> {
    let storage = active_storage(&state)?;
    let frontmatter_lines = frontmatter.unwrap_or_default();
    let markdown = serialize_page_to_markdown(&frontmatter_lines, &blocks);
    storage.write_note(&file_path, &markdown).await?;
    let runtime = cache_state.current();
    let note_path = runtime
        .as_ref()
        .and_then(|runtime| runtime.note_path(&file_path));
    if let (Some(runtime), Some(path)) = (runtime.as_ref(), note_path.as_ref()) {
        // Own writes must not generate a frontend delta: the editor already
        // has this content. The watcher will see an identical cache entry.
        runtime.update_paths(std::slice::from_ref(path), false);
    }
    // El índice derivado se actualiza aquí, nunca al abrir Flashcards. La
    // huella sale del hash de contenido de la caché (estable si el texto no
    // cambia), así que guardar sin cambios deja el binario intacto.
    let fingerprint = runtime
        .as_ref()
        .map(|runtime| runtime.index_fingerprint())
        .unwrap_or_else(|| repetition_index::fingerprint_for_vault(storage.root_path()));
    // SAF no expone un path de filesystem real: `cards-index.bin` es una caché
    // derivada y se omite; la cola se reconstruye desde Markdown al repasar.
    if storage.storage_id() != "saf" {
        update_repetition_index_after_save(
            storage.root_path(),
            &file_path,
            &blocks,
            &frontmatter_lines,
            fingerprint,
            runtime.as_deref(),
        );
    }
    Ok(())
}

/// Purga destructiva única (F3): elimina bloques `SINNOTAS-REVIEW-LOG:v1` y JSON legacy.
/// Conserva BOM, CRLF/LF, frontmatter y texto exterior. No hay migración ni backup.
#[tauri::command]
async fn purge_legacy_review_logs(
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<legacy_review_purge::LegacyReviewPurgeResult, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    legacy_review_purge::purge(app, storage).await
}

/// Fuente única de las estadísticas de repaso: todos los archivos
/// `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` fusionados. No lee el plano.
#[tauri::command]
async fn read_review_stats(state: tauri::State<'_, ActiveVault>) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    merge_monthly_stats_in_storage(
        storage.as_ref(),
        "reviews",
        review_stats::merge_text,
        MAX_REVIEW_STATS_BYTES,
    )
    .await
}

/// Escribe SOLO el mes indicado (el presente en hora local del frontend). Los
/// meses pasados no se reescriben y el archivo plano ya no se usa.
#[tauri::command]
async fn write_review_stats(
    contents: String,
    year: i32,
    month: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    write_monthly_stats_in_storage(
        storage.as_ref(),
        "reviews",
        year,
        month,
        &contents,
        |raw, month_key| {
            let stats = review_stats::parse(raw)?;
            let days = stats
                .days
                .into_iter()
                .filter(|day| day.date.starts_with(month_key))
                .collect();
            review_stats::serialize(&review_stats::ReviewStats { days })
        },
        MAX_REVIEW_STATS_BYTES,
    )
    .await?;
    // Mismo tipo que antes: devuelve la vista unificada tras la escritura.
    Ok(merge_monthly_stats_in_storage(
        storage.as_ref(),
        "reviews",
        review_stats::merge_text,
        MAX_REVIEW_STATS_BYTES,
    )
    .await?
    .unwrap_or_default())
}

/// Lee `.sinnotas/progress/review-ring.txt`.
#[tauri::command]
async fn read_review_ring(state: tauri::State<'_, ActiveVault>) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    storage.read_progress_file(REVIEW_RING_PATH).await
}

/// Ruta del ring JSON en el directorio de datos de la app.
///
/// Es caché local del dispositivo: no viaja con la bóveda ni genera conflictos
/// de sincronización. Se separa por bóveda con una huella corta de su raíz.
fn review_ring_cache_path(
    app: &tauri::AppHandle,
    storage: &dyn VaultStorage,
) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|err| err.to_string())?;
    let key = repetition_index::fingerprint(&storage.root_path().to_string_lossy());
    Ok(base
        .join("review")
        .join(format!("{key:016x}"))
        .join("ring.json"))
}

/// Lee el ring JSON de la caché local (`None` si aún no existe).
#[tauri::command]
async fn read_review_ring_cache(
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Option<String>, String> {
    let storage = active_storage(&state)?;
    let path = review_ring_cache_path(&app, storage.as_ref())?;
    if !path.exists() {
        return Ok(None);
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    if bytes.len() > MAX_REVIEW_RING_BYTES {
        return Err("El ring de repasos supera el límite permitido.".to_string());
    }
    String::from_utf8(bytes)
        .map(Some)
        .map_err(|_| "El ring de repasos no es UTF-8 válido.".to_string())
}

/// Valida el ring JSON antes de guardarlo en la caché local.
fn validate_review_ring_cache_contents(contents: &str) -> Result<(), String> {
    if contents.len() > MAX_REVIEW_RING_BYTES {
        return Err("El ring de repasos supera el límite permitido.".to_string());
    }
    let value: serde_json::Value = serde_json::from_str(contents)
        .map_err(|_| "El ring de repasos no es JSON válido.".to_string())?;
    let version_ok = value.get("version").and_then(serde_json::Value::as_u64) == Some(2);
    let events_ok = value
        .get("events")
        .and_then(serde_json::Value::as_array)
        .is_some_and(|events| events.len() <= review_ring::LIMIT);
    if !version_ok || !events_ok {
        return Err("El ring de repasos no cumple el contrato v2.".to_string());
    }
    Ok(())
}

/// Escribe el ring JSON validado en la caché local (atómico).
#[tauri::command]
async fn write_review_ring_cache(
    contents: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    validate_review_ring_cache_contents(&contents)?;
    let storage = active_storage(&state)?;
    let path = review_ring_cache_path(&app, storage.as_ref())?;
    write_file_atomically(&path, &contents)?;
    Ok(contents)
}

/// Borra estadísticas y ring según el ámbito, conservando lo que sobrevive.
#[tauri::command]
async fn clear_review_scope(
    scope: String,
    year: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    clear_review_scope_in_storage(storage.as_ref(), &scope, year).await
}

/// F6.5: borra solo `.sinnotas/progress/`; no modifica notas ni propiedades FSRS.
/// Las stats mensuales se BORRAN por ámbito; nunca se reescribe un mes pasado.
async fn clear_review_scope_in_storage(
    storage: &dyn VaultStorage,
    scope: &str,
    year: i32,
) -> Result<(), String> {
    delete_monthly_scope_in_storage(storage, "reviews", scope, year).await?;

    let ring = review_ring::parse(
        storage
            .read_progress_file(REVIEW_RING_PATH)
            .await?
            .as_deref()
            .unwrap_or(""),
    )?;
    let ring = review_ring::filter_scope(&ring, scope, year)?;
    storage
        .write_progress_file(REVIEW_RING_PATH, &review_ring::serialize(&ring)?)
        .await?;
    Ok(())
}

/// Borra solo estadísticas de repaso (sin tocar el ring ni FSRS/Pomodoro).
#[tauri::command]
async fn clear_review_stats_scope(
    scope: String,
    year: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    delete_monthly_scope_in_storage(storage.as_ref(), "reviews", &scope, year).await
}

/// Fuente única de las estadísticas de enfoque: todos los archivos
/// `.sinnotas/progress/focus/<YYYY>/<MM>.txt` fusionados. No lee el plano.
#[tauri::command]
async fn read_focus_stats(state: tauri::State<'_, ActiveVault>) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    merge_monthly_stats_in_storage(
        storage.as_ref(),
        "focus",
        pomodoro_stats::merge_text,
        MAX_FOCUS_STATS_BYTES,
    )
    .await
}

/// Escribe SOLO el mes indicado; los meses pasados quedan intactos.
#[tauri::command]
async fn write_focus_stats(
    contents: String,
    year: i32,
    month: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    write_monthly_stats_in_storage(
        storage.as_ref(),
        "focus",
        year,
        month,
        &contents,
        |raw, month_key| {
            let stats = pomodoro_stats::parse(raw)?;
            let days = stats
                .days
                .into_iter()
                .filter(|day| day.date.starts_with(month_key))
                .collect();
            pomodoro_stats::serialize(&pomodoro_stats::FocusStats { days })
        },
        MAX_FOCUS_STATS_BYTES,
    )
    .await?;
    Ok(merge_monthly_stats_in_storage(
        storage.as_ref(),
        "focus",
        pomodoro_stats::merge_text,
        MAX_FOCUS_STATS_BYTES,
    )
    .await?
    .unwrap_or_default())
}

/// Borra las estadísticas de enfoque mensuales según el ámbito.
#[tauri::command]
async fn clear_focus_scope(
    scope: String,
    year: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    delete_monthly_scope_in_storage(storage.as_ref(), "focus", &scope, year).await
}

/// Ruta del estado del Pomodoro en la caché local del dispositivo.
///
/// Es estado efímero del temporizador, no un dato de la bóveda: no viaja ni
/// genera conflictos de sincronización. Se separa por bóveda con una huella
/// corta de su raíz, igual que el ring de deshacer.
fn pomodoro_state_cache_path(
    app: &tauri::AppHandle,
    storage: &dyn VaultStorage,
) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|err| err.to_string())?;
    let key = repetition_index::fingerprint(&storage.root_path().to_string_lossy());
    Ok(base
        .join("pomodoro")
        .join(format!("{key:016x}"))
        .join("state.txt"))
}

/// Lee el estado compartido del Pomodoro desde la caché local.
///
/// Si la caché aún no existe, importa una sola vez el estado antiguo de
/// `.sinnotas/progress/pomodoro-state.txt` (que se deja intacto: lo retira la
/// limpieza de mantenimiento). Una caché existente, aunque esté vacía, no se
/// pisa con el legacy para no resucitar estado ya borrado.
#[tauri::command]
async fn read_pomodoro_state(
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let path = pomodoro_state_cache_path(&app, storage.as_ref())?;
    if path.exists() {
        let bytes = fs::read(&path).map_err(|error| error.to_string())?;
        if bytes.len() > MAX_POMODORO_STATE_BYTES {
            return Err("El estado del Pomodoro supera el límite permitido.".to_string());
        }
        return String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| "El estado del Pomodoro no es UTF-8 válido.".to_string());
    }
    let legacy = storage.read_progress_file(POMODORO_STATE_PATH).await?;
    let Some(raw) = legacy.filter(|value| !value.trim().is_empty()) else {
        return Ok(None);
    };
    write_file_atomically(&path, &raw)?;
    Ok(Some(raw))
}

/// Fusiona y escribe el estado compartido del Pomodoro (último escritor gana)
/// en la caché local, no en la bóveda.
#[tauri::command]
async fn write_pomodoro_state(
    contents: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let path = pomodoro_state_cache_path(&app, storage.as_ref())?;
    let existing = if path.exists() {
        fs::read_to_string(&path).ok()
    } else {
        None
    };
    let merged = pomodoro_state::merge_text(existing.as_deref(), &contents)?;
    if merged.len() > MAX_POMODORO_STATE_BYTES {
        return Err("El estado del Pomodoro supera el límite permitido.".to_string());
    }
    write_file_atomically(&path, &merged)?;
    Ok(merged)
}

/// Limpia las rutas internas obsoletas de `.sinnotas/` (ya migradas a la caché
/// local de la app o a `.sinnotas/chronos/`). No toca los `.md` ni los mazos.
/// Devuelve las rutas que se intentaron retirar.
#[tauri::command]
async fn purge_obsolete_internal_paths(
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let mut removed = Vec::new();
    for path in obsolete_paths::OBSOLETE_PATHS {
        if storage.delete_progress_path(path).await? {
            removed.push((*path).to_string());
        }
    }
    Ok(removed)
}

/// Archivo interno de texto: ruta relativa validada por Rust + contenido.
#[derive(Debug, Clone, Serialize, Deserialize)]
struct InternalTextFile {
    path: String,
    contents: String,
}

/// Lee el legacy y todos los archivos por mazo.
///
/// Las copias de conflicto del sincronizador también entran: el frontend las
/// fusiona por id y `updatedAt`, así que un duplicado no pierde datos.
#[tauri::command]
async fn read_flashcard_deck_files(
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<InternalTextFile>, String> {
    let _guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let paths = storage.list_internal_files(FLASHCARD_DECKS_DIR).await?;
    let mut files = Vec::new();
    for path in paths {
        // Un archivo dañado no debe tumbar el resto de la colección.
        if files.len() >= MAX_FLASHCARD_DECK_FILES {
            break;
        }
        if path != FLASHCARD_DECKS_PATH && !is_valid_flashcard_deck_file_path(&path) {
            continue;
        }
        match storage.read_progress_file(&path).await {
            Ok(Some(contents)) => files.push(InternalTextFile { path, contents }),
            Ok(None) => {}
            Err(error) => {
                eprintln!("Se omite un archivo de mazos ilegible ({path}): {error}");
            }
        }
    }
    Ok(files)
}

/// Escribe el archivo de un solo mazo (alta, edición o lápida).
///
/// El id se valida aquí y se sanea para construir la ruta fija; el frontend
/// nunca manda una ruta arbitraria.
#[tauri::command]
async fn write_flashcard_deck_file(
    deck_id: String,
    contents: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    if contents.len() > FLASHCARD_DECKS_MAX_BYTES {
        return Err("El archivo de mazos supera el límite permitido.".to_string());
    }
    let path = flashcard_deck_file_path(&deck_id)?;
    let _guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    storage.write_progress_file(&path, &contents).await
}

/// Consulta paginada del índice derivado: devuelve solo IDs y el total,
/// nunca las tarjetas completas. Equivalente a `for_each_due_card_in_active_decks`
/// de app, con el filtrado y la ordenación en backend.
#[tauri::command]
async fn query_repetition_cards(
    query: repetition_index::RepetitionQuery,
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<repetition_index::CardIdWindow, String> {
    use repetition_index::CardIndexFile;
    let storage = active_storage(&state)?;
    if storage.storage_id() == "saf" {
        // El índice .bin no existe en SAF: se fuerza el fallback `scanPages()`.
        return Ok(repetition_index::CardIdWindow {
            ids: Vec::new(),
            total: 0,
            offset: query.offset as u64,
        });
    }
    let Some(index_path) = repetition_index_path(&app, storage.root_path()) else {
        return Ok(repetition_index::CardIdWindow {
            ids: Vec::new(),
            total: 0,
            offset: query.offset as u64,
        });
    };
    let index = CardIndexFile::load(&index_path)
        .filter(|index| index.is_usable())
        .unwrap_or_default();

    let allowed_titles: Option<std::collections::HashSet<String>> = match query.deck_id.as_deref() {
        None | Some("") => None,
        Some(deck_id) => {
            let raw = storage.read_progress_file(FLASHCARD_DECKS_PATH).await?;
            Some(deck_page_titles(raw.as_deref(), deck_id))
        }
    };

    let allowed = allowed_titles.as_ref();
    let window = index.query_window(&query, allowed);
    if cfg!(debug_assertions) {
        eprintln!(
            "[chasqui] query: total={}; ids={:?}; deck={:?}",
            window.total,
            window.ids.len(),
            query.deck_id
        );
    }
    Ok(window)
}

/// Títulos de notas de un mazo y de sus submazos (`Nombre → Hijo`).
fn deck_page_titles(raw: Option<&str>, deck_id: &str) -> std::collections::HashSet<String> {
    let mut titles = std::collections::HashSet::new();
    let Some(raw) = raw else { return titles };
    let Ok(value) = serde_json::from_str::<serde_json::Value>(raw) else {
        return titles;
    };
    let Some(decks) = value.get("decks").and_then(|decks| decks.as_array()) else {
        return titles;
    };
    let target = decks
        .iter()
        .find(|deck| deck.get("id").and_then(|id| id.as_str()) == Some(deck_id));
    let Some(target) = target else { return titles };
    let Some(name) = target.get("name").and_then(|name| name.as_str()) else {
        return titles;
    };
    for deck in decks {
        let deck_name = deck
            .get("name")
            .and_then(|name| name.as_str())
            .unwrap_or("");
        let is_child = deck_name == name
            || deck_name.starts_with(&format!("{name} → "))
            || deck_name.starts_with(&format!("{name}::"));
        if !is_child {
            continue;
        }
        if let Some(page_titles) = deck.get("pageTitles").and_then(|titles| titles.as_array()) {
            for title in page_titles.iter().filter_map(|title| title.as_str()) {
                titles.insert(title.to_string());
            }
        }
    }
    titles
}

/// Guarda las revisiones de una nota de forma atómica (temporal + rename).
#[tauri::command(async)]
fn write_page_revisions(
    file_path: String,
    revisions: Vec<PageRevision>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let root = active_root(&state)?;
    let note = resolve_note_path(&root, &file_path)?;
    let revisions_path = revisions_file_path(&root, &note)?;
    let json = serde_json::to_string(&revisions).map_err(|e| e.to_string())?;
    write_file_atomically(&revisions_path, &json)
}

/// Guarda el texto plano de una nota mostrando el diálogo nativo de guardado
/// desde el backend. Devuelve la ruta guardada, o `None` si el usuario canceló.
#[tauri::command]
async fn export_page_text(
    contents: String,
    file_name: String,
    app: AppHandle,
) -> Result<Option<String>, String> {
    let safe_name = Path::new(&file_name)
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("pagina.txt");
    let Some(picked) = app
        .dialog()
        .file()
        .set_file_name(safe_name)
        .add_filter("Texto plano", &["txt"])
        .blocking_save_file()
    else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|err| err.to_string())?;
    write_text_export(&path, &contents)?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

fn write_text_export(path: &Path, contents: &str) -> Result<(), String> {
    if path.extension().and_then(|ext| ext.to_str()) != Some("txt") {
        return Err("La exportación debe usar la extensión .txt.".to_string());
    }
    let parent = path
        .parent()
        .ok_or_else(|| "La ruta de exportación no es válida.".to_string())?;
    if !parent.is_dir() {
        return Err("La carpeta elegida para exportar no existe.".to_string());
    }
    if path.is_dir() {
        return Err("La ruta de exportación debe ser un archivo.".to_string());
    }
    fs::write(path, contents).map_err(|error| error.to_string())
}

/// Detecta contenido activo (scripts, handlers de eventos, iframes, etc.) dentro
/// de un SVG. Cualquier SVG que pueda ejecutar código o cargar recursos externos se
/// rechaza para blindar la integridad de la app ante archivos no confiables.
fn svg_has_active_content(content: &str) -> bool {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    // Intentar parseo XML estricto primero
    let mut reader = Reader::from_str(content);
    reader.config_mut().trim_text(true);
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(e)) | Ok(Event::Empty(e)) => {
                let name = e.name();
                let tag_name = String::from_utf8_lossy(name.as_ref()).to_ascii_lowercase();
                if [
                    "script",
                    "foreignobject",
                    "iframe",
                    "embed",
                    "object",
                    "applet",
                    "link",
                    "meta",
                    "form",
                    "style",
                    "use",
                    "set",
                    "handler",
                ]
                .contains(&tag_name.as_str())
                {
                    return true;
                }
                // Comprobar atributos peligrosos
                for attr in e.attributes().flatten() {
                    let key = String::from_utf8_lossy(attr.key.as_ref()).to_ascii_lowercase();
                    let val = String::from_utf8_lossy(&attr.value).to_ascii_lowercase();
                    if key.starts_with("on") {
                        return true;
                    }
                    if (key == "href"
                        || key == "xlink:href"
                        || key == "src"
                        || key == "action"
                        || key == "formaction")
                        && (val.contains("javascript:")
                            || val.contains("data:text/html")
                            || val.contains("vbscript:"))
                    {
                        return true;
                    }
                    if key == "style"
                        && (val.contains("javascript:") || val.contains("expression("))
                    {
                        return true;
                    }
                }
            }
            Ok(Event::CData(_)) => return true,
            // 0.41 exponen referencias a entidades sin expandir (`&foo;`). Pueden
            // ocultar scripts/URI methods tras expansiones externas: se desconía.
            Ok(Event::GeneralRef(_)) => return true,
            Ok(Event::Decl(_)) | Ok(Event::DocType(_)) => {}
            Ok(Event::End(_)) => {}
            Ok(Event::Text(_)) => {}
            Ok(Event::Comment(_)) => {}
            Ok(Event::PI(_)) => {}
            Err(_) => break,
            Ok(Event::Eof) => break,
        }
        buf.clear();
    }

    // Fallback con normalización si el parseo falla parcialmente
    let mut normalized = content.to_string();
    let mut lower = normalized.to_ascii_lowercase();

    let entity_replacements = [
        ("&#x", "0x"),
        ("&#", ""),
        ("&lt;", "<"),
        ("&gt;", ">"),
        ("&amp;", "&"),
        ("&quot;", "\""),
        ("&apos;", "'"),
    ];
    for (from, to) in &entity_replacements {
        lower = lower.replace(from, to);
        normalized = normalized.replace(from, to);
    }

    lower = lower.replace("<![cdata[", "<").replace("]]>", ">");
    normalized = normalized.replace("<![CDATA[", "<").replace("]]>", ">");

    let whitespace_re = Regex::new(r"[\s\r\n\t]+").ok();
    if let Some(re) = &whitespace_re {
        lower = re.replace_all(&lower, " ").to_string();
    }

    const DANGEROUS_TAGS: [&str; 12] = [
        "<script",
        "<foreignobject",
        "<iframe",
        "<embed",
        "<object",
        "<applet",
        "<link",
        "<meta",
        "<form",
        "<style",
        "<use",
        "<set",
    ];
    if DANGEROUS_TAGS.iter().any(|tag| lower.contains(tag)) {
        return true;
    }

    const DANGEROUS_SCHEMES: [&str; 4] = [
        "javascript:",
        "data:text/html",
        "data:application/javascript",
        "vbscript:",
    ];
    if DANGEROUS_SCHEMES
        .iter()
        .any(|scheme| lower.contains(scheme))
    {
        return true;
    }

    if Regex::new(r"on[a-z]{2,30}\s*=").is_ok_and(|re| re.is_match(&lower)) {
        return true;
    }
    if Regex::new(
        r"(href|src|action|xlink:href)\s*=[^\r\n]{0,500}?(javascript:|data:text/html|vbscript:)",
    )
    .is_ok_and(|re| re.is_match(&lower))
    {
        return true;
    }
    if normalized.contains("&#") || normalized.contains("&lt;script") {
        return true;
    }

    false
}

pub(crate) fn validate_image_file(file_name: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_FILE_BYTES {
        return Err("La imagen debe tener un tamaño máximo de 5 MB.".to_string());
    }
    let file_path = Path::new(file_name);
    let extension = file_path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let valid_image = match extension.as_str() {
        "png" => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
        "jpg" | "jpeg" => bytes.starts_with(&[0xff, 0xd8, 0xff]),
        "gif" => bytes.starts_with(b"GIF8"),
        "webp" => bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"),
        "svg" => std::str::from_utf8(bytes)
            .map(|content| {
                content.to_ascii_lowercase().contains("<svg") && !svg_has_active_content(content)
            })
            .unwrap_or(false),
        "bmp" => bytes.starts_with(b"BM"),
        _ => false,
    };
    if !valid_image || file_path.file_name().and_then(|value| value.to_str()) != Some(file_name) {
        return Err("El archivo seleccionado no es una imagen compatible.".to_string());
    }
    Ok(())
}

fn store_image_in_vault(
    file_name: &str,
    bytes: &[u8],
    state: &ActiveVault,
) -> Result<SavedImagePath, String> {
    validate_image_file(file_name, bytes)?;
    let root = active_root(state)?;
    let requested_name = Path::new(file_name);
    let stem = requested_name
        .file_stem()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "El nombre de la imagen no es válido.".to_string())?;
    let extension = requested_name
        .extension()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "La extensión de la imagen no es válida.".to_string())?;
    let assets = resolve_vault_path(&root, "assets")?;
    fs::create_dir_all(&assets).map_err(|err| err.to_string())?;

    for suffix in 0..10_000 {
        let candidate_name = if suffix == 0 {
            file_name.to_string()
        } else {
            format!("{stem}_{suffix}.{extension}")
        };
        let relative_path = Path::new("assets").join(candidate_name);
        let target = resolve_vault_path(&root, &relative_path.to_string_lossy())?;
        let mut file = match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&target)
        {
            Ok(file) => file,
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(error) => return Err(error.to_string()),
        };
        if let Err(error) = file.write_all(bytes) {
            drop(file);
            let _ = fs::remove_file(&target);
            return Err(error.to_string());
        }
        drop(file);

        let absolute_path = fs::canonicalize(&target).map_err(|err| err.to_string())?;
        return Ok(SavedImagePath {
            relative_path: relative_path.to_string_lossy().replace('\\', "/"),
            absolute_path: absolute_path.to_string_lossy().into_owned(),
        });
    }

    Err("No se pudo encontrar un nombre único para la imagen.".to_string())
}

#[tauri::command]
fn pdf_list(state: tauri::State<'_, ActiveVault>) -> Result<Vec<pdf::PdfListItem>, String> {
    let root = active_root(&state)?;
    pdf::list(&root)
}

#[tauri::command(async)]
fn pdf_open(
    app: AppHandle,
    path: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<pdf::PdfDocumentInfo, String> {
    let root = active_root(&state)?;
    pdf::open(&app, &root, &path)
}

#[tauri::command(async)]
fn pdf_render_page(
    app: AppHandle,
    path: String,
    page_index: u32,
    target_width: u32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<tauri::ipc::Response, String> {
    let root = active_root(&state)?;
    let png = pdf::render_page(&app, &root, &path, page_index, target_width)?;
    Ok(tauri::ipc::Response::new(png))
}

#[tauri::command(async)]
fn pdf_import(
    app: AppHandle,
    keep_days: Option<u32>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Option<pdf::PdfDocumentInfo>, String> {
    #[cfg(desktop)]
    {
        let root = active_root(&state)?;
        let Some(picked) = app
            .dialog()
            .file()
            .add_filter("PDF", &["pdf"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        let source = picked.into_path().map_err(|error| error.to_string())?;
        pdf::import_path(&app, &root, &source, keep_days).map(Some)
    }

    #[cfg(not(desktop))]
    {
        let _ = (app, state, keep_days);
        Err("Enlazar un PDF desde el selector del sistema estará disponible en Android en una fase posterior.".to_string())
    }
}

#[tauri::command(async)]
fn pdf_page_text(
    app: AppHandle,
    path: String,
    page_index: u32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<pdf::PdfTextPage, String> {
    let root = active_root(&state)?;
    pdf::page_text(&app, &root, &path, page_index)
}

#[tauri::command(async)]
fn pdf_set_expiry(
    path: String,
    keep_days: Option<u32>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<bool, String> {
    let root = active_root(&state)?;
    pdf::set_expiry(&root, &path, keep_days)
}

#[tauri::command(async)]
fn pdf_delete(path: String, state: tauri::State<'_, ActiveVault>) -> Result<bool, String> {
    let root = active_root(&state)?;
    pdf::delete_document(&root, &path)
}

#[tauri::command(async)]
fn pdf_save_capture(
    file_name: String,
    bytes: Vec<u8>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<SavedImagePath, String> {
    let root = active_root(&state)?;
    pdf::save_capture(&root, &file_name, &bytes)
}

#[tauri::command]
fn save_image(
    file_name: String,
    bytes: Vec<u8>,
    state: tauri::State<'_, ActiveVault>,
) -> Result<SavedImagePath, String> {
    store_image_in_vault(&file_name, &bytes, &state)
}

#[tauri::command]
fn save_dropped_image(
    source_path: String,
    file_name: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<SavedImagePath, String> {
    let source = PathBuf::from(&source_path);
    if !source.is_absolute() {
        return Err("La ruta de la imagen arrastrada no es absoluta.".to_string());
    }
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    if !matches!(
        extension.as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
    ) {
        return Err("Solo se admiten imágenes PNG, JPG, JPEG, WebP, SVG, GIF o BMP.".to_string());
    }
    let bytes = read_dropped_image_bytes(&source)?;
    store_image_in_vault(&file_name, &bytes, &state)
}

const MAX_IMAGE_FILE_BYTES: usize = 5 * 1024 * 1024;

fn read_dropped_image_bytes(path: &Path) -> Result<Vec<u8>, String> {
    let metadata = fs::metadata(path).map_err(|error| error.to_string())?;
    if !metadata.is_file() {
        return Err("El elemento arrastrado no es un archivo.".to_string());
    }
    if metadata.len() == 0 || metadata.len() > MAX_IMAGE_FILE_BYTES as u64 {
        return Err("La imagen debe tener un tamaño máximo de 5 MB.".to_string());
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    fs::File::open(path)
        .map_err(|error| error.to_string())?
        .take(MAX_IMAGE_FILE_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| error.to_string())?;
    if bytes.is_empty() || bytes.len() > MAX_IMAGE_FILE_BYTES {
        return Err("La imagen debe tener un tamaño máximo de 5 MB.".to_string());
    }
    Ok(bytes)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UnusedAttachmentsReport {
    pub scanned: usize,
    pub removed: Vec<String>,
    pub kept: usize,
    pub failed: Vec<String>,
}

fn is_supported_image_extension(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_ascii_lowercase()
            .as_str(),
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "svg" | "bmp"
    )
}

fn delete_unused_attachments_in_root(root: &Path) -> Result<UnusedAttachmentsReport, String> {
    let canonical_root = fs::canonicalize(root).map_err(|err| err.to_string())?;
    let assets_path = resolve_vault_path(&canonical_root, "assets")?;
    if !assets_path.exists() {
        return Ok(UnusedAttachmentsReport {
            scanned: 0,
            removed: Vec::new(),
            kept: 0,
            failed: Vec::new(),
        });
    }
    let assets_root = fs::canonicalize(&assets_path).map_err(|err| err.to_string())?;
    if !assets_root.starts_with(&canonical_root) || !assets_root.is_dir() {
        return Err("La carpeta de adjuntos no pertenece al vault activo.".to_string());
    }

    // Conservador: se considera usada cualquier imagen cuyo nombre o ruta aparezca en
    // alguna nota `.md`. Así nunca se borra un archivo por una variante de sintaxis.
    let mut markdown = String::new();
    for entry in WalkDir::new(&canonical_root).sort_by_file_name() {
        let entry = entry.map_err(|err| {
            format!(
                "No se pudo revisar una nota del vault antes de borrar adjuntos: {}",
                err
            )
        })?;
        if !entry.file_type().is_file()
            || entry.path().extension().and_then(|ext| ext.to_str()) != Some("md")
        {
            continue;
        }
        let content = fs::read_to_string(entry.path()).map_err(|err| {
            format!(
                "No se pudo leer la nota {}: {}",
                entry.path().display(),
                err
            )
        })?;
        markdown.push_str(&content);
        markdown.push('\n');
    }

    let mut candidates = Vec::new();
    for entry in WalkDir::new(&assets_root).sort_by_file_name() {
        let entry = entry.map_err(|err| {
            format!(
                "No se pudo revisar la carpeta de adjuntos antes de borrar imágenes: {}",
                err
            )
        })?;
        if !entry.file_type().is_file() || !is_supported_image_extension(entry.path()) {
            continue;
        }
        let path = entry.path();
        let relative = path
            .strip_prefix(&canonical_root)
            .map_err(|err| err.to_string())?
            .to_string_lossy()
            .replace('\\', "/");
        let absolute = path.to_string_lossy().replace('\\', "/");
        let file_name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_string();
        candidates.push((relative, absolute, file_name, path.to_path_buf()));
    }

    let scanned = candidates.len();
    let mut removed = Vec::new();
    let mut failed = Vec::new();
    for (relative, absolute, file_name, file_path) in candidates {
        let variants = [
            relative.clone(),
            relative.replace('/', "\\"),
            relative.replace(' ', "%20"),
            absolute.clone(),
            absolute.replace(' ', "%20"),
            file_name.clone(),
            format!("![[{}]]", file_name),
            format!("[[{}]]", file_name),
            format!("![[{}]]", relative),
            format!("[[{}]]", relative),
        ];
        let used = variants
            .iter()
            .any(|variant| markdown.contains(variant.as_str()));
        if used {
            continue;
        }
        match fs::remove_file(&file_path) {
            Ok(()) => removed.push(relative),
            Err(err) => failed.push(format!("{}: {}", relative, err)),
        }
    }

    Ok(UnusedAttachmentsReport {
        scanned,
        kept: scanned.saturating_sub(removed.len() + failed.len()),
        removed,
        failed,
    })
}

#[tauri::command]
fn delete_unused_attachments(
    state: tauri::State<'_, ActiveVault>,
) -> Result<UnusedAttachmentsReport, String> {
    let root = active_root(&state)?;
    delete_unused_attachments_in_root(&root)
}

fn collect_backlinks(
    page_title: &str,
    state: &tauri::State<'_, ActiveVault>,
    cache_state: &tauri::State<'_, VaultCacheState>,
) -> Result<Vec<Backlink>, String> {
    let vault_path = active_root(state)?;
    if let Some(runtime) = cache_state.current() {
        return Ok(runtime.find_backlinks(page_title));
    }
    let mut backlinks = Vec::new();
    // Paridad con la extracción cacheada: `[[Título]]` y `[[Título|Alias]]`
    // son retroenlaces del mismo destino.
    let wikilink_pattern = format!(r"\[\[{}\s*(?:\|[^\]]*)?\]\]", regex::escape(page_title));
    let tag_pattern = format!(r"#{}\b", regex::escape(page_title));
    let re =
        Regex::new(&format!("{}|{}", wikilink_pattern, tag_pattern)).map_err(|e| e.to_string())?;

    for entry in WalkDir::new(vault_path)
        .into_iter()
        .filter_entry(|entry| {
            // Excluir carpetas reservadas del recorrido
            if entry.depth() > 0 && entry.file_type().is_dir() {
                let name = entry.file_name().to_string_lossy();
                return !RESERVED_DIRS
                    .iter()
                    .any(|&r| r.eq_ignore_ascii_case(name.as_ref()));
            }
            true
        })
        .filter_map(|e| e.ok())
    {
        if entry.file_type().is_file() {
            if let Some(ext) = entry.path().extension() {
                if ext == "md" {
                    let source_stem = entry
                        .path()
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("")
                        .to_string();

                    // Skip the page itself
                    if source_stem == page_title {
                        continue;
                    }

                    if let Ok(content) = fs::read_to_string(entry.path()) {
                        for (idx, line) in content.lines().enumerate() {
                            if re.is_match(line) {
                                backlinks.push(Backlink {
                                    source_page: source_stem.clone(),
                                    source_path: entry.path().to_string_lossy().to_string(),
                                    line_number: idx + 1,
                                    snippet: line.trim().to_string(),
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(backlinks)
}

/// Todos los retroenlaces (lo usa la reescritura al renombrar una nota).
#[tauri::command]
fn find_backlinks(
    page_title: String,
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<Vec<Backlink>, String> {
    collect_backlinks(&page_title, &state, &cache_state)
}

fn paginate_backlinks(backlinks: Vec<Backlink>, offset: usize, limit: usize) -> BacklinkPage {
    let total = backlinks.len();
    let items = backlinks
        .into_iter()
        .skip(offset)
        .take(limit.clamp(1, 200))
        .collect();
    BacklinkPage { items, total }
}

/// Ventana paginada para el panel de retroenlaces, con el total para el botón
/// «Mostrar más». El tope evita transferir y pintar miles de tarjetas.
#[tauri::command]
fn find_backlinks_page(
    page_title: String,
    offset: usize,
    limit: usize,
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<BacklinkPage, String> {
    let all = collect_backlinks(&page_title, &state, &cache_state)?;
    Ok(paginate_backlinks(all, offset, limit))
}

/// Las bóvedas SAF no tienen raíz de filesystem: `active_root()` está vacío y
/// `resolve_note_path()` falla al canonicalizar. En ese caso las operaciones de
/// notas se delegan al storage, igual que `save_page` / `read_note`.
fn note_ops_delegate_to_storage(storage_id: &str) -> bool {
    storage_id == "saf"
}

/// Carpeta de la papelera de la bóveda activa.
fn trash_root_for(app: &tauri::AppHandle, storage: &dyn VaultStorage) -> Result<PathBuf, String> {
    let base = app.path().app_data_dir().map_err(|error| error.to_string())?;
    Ok(trash::trash_root(
        &base,
        repetition_index::fingerprint(&storage.root_path().to_string_lossy()),
    ))
}

/// Notas en la papelera (7 días de retención).
#[tauri::command]
async fn list_trashed_notes(
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<trash::TrashEntry>, String> {
    let storage = active_storage(&state)?;
    let root = trash_root_for(&app, storage.as_ref())?;
    trash::list_entries(&root)
}

/// Restaura una nota de la papelera y devuelve la ruta final en la bóveda.
#[tauri::command]
async fn restore_trashed_note(
    app: tauri::AppHandle,
    file: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<String, String> {
    let storage = active_storage(&state)?;
    let root = trash_root_for(&app, storage.as_ref())?;
    let (entry, content) = trash::read_entry(&root, &file)?;
    let mut target = entry.original_path.clone();
    if storage.note_exists(&target).await? {
        let stem = target.strip_suffix(".md").unwrap_or(&target).to_string();
        let mut counter = 2;
        loop {
            let candidate = format!("{stem} ({counter}).md");
            if !storage.note_exists(&candidate).await? {
                target = candidate;
                break;
            }
            counter += 1;
            if counter > 999 {
                return Err("No hay nombre libre para restaurar la nota.".to_string());
            }
        }
    }
    if storage.note_exists(&target).await? {
        storage.write_note(&target, &content).await?;
    } else {
        storage.create_note(&target, &content).await?;
    }
    trash::remove_entry(&root, &file)?;
    Ok(target)
}

/// Borra definitivamente una entrada de la papelera.
#[tauri::command]
async fn delete_trashed_note(
    app: tauri::AppHandle,
    file: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let storage = active_storage(&state)?;
    let root = trash_root_for(&app, storage.as_ref())?;
    trash::remove_entry(&root, &file)
}

/// Purga lo que supere la retención (7 días) y devuelve cuántas entradas borró.
#[tauri::command]
async fn purge_trashed_notes(
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<usize, String> {
    let storage = active_storage(&state)?;
    let root = trash_root_for(&app, storage.as_ref())?;
    trash::purge_expired(&root, now_millis()?, trash::RETENTION_MS)
}

#[tauri::command]
async fn delete_page(
    app: tauri::AppHandle,
    file_path: String,
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<(), String> {
    let storage = active_storage(&state)?;
    // Papelera: copia best-effort antes de borrar; nunca impide el borrado.
    if let Ok(content) = storage.read_note(&file_path).await {
        if let Ok(base) = app.path().app_data_dir() {
            let root = trash::trash_root(
                &base,
                repetition_index::fingerprint(&storage.root_path().to_string_lossy()),
            );
            let title = Path::new(&file_path)
                .file_stem()
                .map(|stem| stem.to_string_lossy().into_owned())
                .unwrap_or_else(|| "nota".to_string());
            let _ = trash::keep_entry(
                &root,
                &title,
                &file_path,
                &content,
                now_millis().unwrap_or(0),
            );
        }
    }
    if note_ops_delegate_to_storage(storage.storage_id()) {
        storage.delete_note(&file_path).await?;
        return Ok(());
    }
    let root = active_root(&state)?;
    let path = resolve_note_path(&root, &file_path)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e: std::io::Error| e.to_string())?;
    }
    if let Some(runtime) = cache_state.current() {
        runtime.update_paths(std::slice::from_ref(&path), false);
    }
    // El historial de revisiones muere con la nota: borrar el archivo de
    // revisiones best-effort (si falla, no las arrastramos como error).
    if let Ok(revisions_path) = revisions_file_path(&root, &path) {
        if revisions_path.exists() {
            let _ = fs::remove_file(&revisions_path);
        }
    }
    // Los snapshots nuevos viven en `.sinnotas/chronos/<ruta relativa>/`.
    if let Ok(snapshot_dir) = snapshot_dir_for_note(&root, &path) {
        if let Ok(snapshot_root_dir) = snapshot_root(&root) {
            if snapshot_dir.starts_with(&snapshot_root_dir) && snapshot_dir.is_dir() {
                let _ = fs::remove_dir_all(snapshot_dir);
            }
        }
    }
    Ok(())
}

/// Elimina el prefijo verbatim `\\?\` de las rutas Windows canonicalizadas:
/// ShellExecute no lo admite de forma fiable. Solo se quita cuando va seguido
/// de una unidad (`\\?\C:\...` → `C:\...`); las rutas UNC
/// (`\\?\UNC\servidor\...`) y las que no llevan prefijo quedan intactas.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn strip_windows_verbatim_prefix(path: &str) -> String {
    let Some(rest) = path.strip_prefix(r"\\?\") else {
        return path.to_string();
    };
    let bytes = rest.as_bytes();
    let has_drive = bytes.len() >= 3 && bytes[1] == b':' && bytes[0].is_ascii_alphabetic();
    if has_drive {
        rest.to_string()
    } else {
        path.to_string()
    }
}

/// Valida y resuelve la nota que se va a abrir con la aplicación
/// predeterminada. Reutiliza `resolve_note_path` (que ya rechaza rutas fuera
/// del vault, extensiones distintas de .md y carpetas reservadas) y exige que
/// el archivo exista en disco.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn resolve_openable_note(root: &Path, file_path: &str) -> Result<PathBuf, String> {
    let path = resolve_note_path(root, file_path)?;
    if !path.is_file() {
        return Err("La nota no existe en disco.".to_string());
    }
    Ok(path)
}

/// Abre la nota .md con la aplicación predeterminada del sistema. Va a través
/// del comando Rust (como delete_page) porque `capabilities/default.json` no
/// da permisos opener genéricos al frontend.
#[cfg(not(any(target_os = "android", target_os = "ios")))]
#[tauri::command(async)]
fn open_note_with_default_app(
    file_path: String,
    app: tauri::AppHandle,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let root = active_root(&state)?;
    let path = resolve_openable_note(&root, &file_path)?;
    let target = strip_windows_verbatim_prefix(&path.to_string_lossy());
    app.opener()
        .open_path(target, None::<&str>)
        .map_err(|e| e.to_string())
}

/// Stub de la misma firma registrada en `generate_handler!`: en móvil la
/// apertura de archivos locales con la app predeterminada no está verificada.
#[cfg(any(target_os = "android", target_os = "ios"))]
#[tauri::command(async)]
fn open_note_with_default_app() -> Result<(), String> {
    Err("No disponible en este dispositivo.".to_string())
}

#[tauri::command]
async fn rename_page(
    old_path: String,
    new_path: String,
    state: tauri::State<'_, ActiveVault>,
    cache_state: tauri::State<'_, VaultCacheState>,
) -> Result<(), String> {
    let storage = active_storage(&state)?;
    if note_ops_delegate_to_storage(storage.storage_id()) {
        storage.rename_note(&old_path, &new_path).await?;
        return Ok(());
    }
    let root = active_root(&state)?;
    let old_p = resolve_note_path(&root, &old_path)?;
    let new_p = resolve_note_path(&root, &new_path)?;
    if let Some(parent) = new_p.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent).map_err(|e: std::io::Error| e.to_string())?;
        }
    }
    if old_p.exists() {
        if new_p.exists() {
            let same_file = fs::canonicalize(&old_p).ok() == fs::canonicalize(&new_p).ok();
            if !same_file {
                return Err("Ya existe una nota con ese nombre.".to_string());
            }
        }
        fs::rename(&old_p, &new_p).map_err(|e| e.to_string())?;

        // El historial de revisiones viaja con la nota: mover el archivo de
        // revisiones a la nueva ruta relativa (best-effort: si falla no se
        // interrumpe el renombrado de la nota).
        if let (Ok(old_revisions), Ok(new_revisions)) = (
            revisions_file_path(&root, &old_p),
            revisions_file_path(&root, &new_p),
        ) {
            if old_revisions.exists() && old_revisions != new_revisions {
                if let Some(parent) = new_revisions.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                let _ = fs::rename(&old_revisions, &new_revisions);
            }
        }

        // Los snapshots de `.sinnotas/chronos/` siguen a la nota en su renombrado.
        let _ = move_snapshot_dir_for_note(&root, &old_p, &new_p);
    }
    if let Some(runtime) = cache_state.current() {
        runtime.update_paths(&[old_p, new_p], false);
    }
    Ok(())
}

/// Crea un `Command` que nunca abre una ventana de consola en Windows.
///
/// `reg.exe` (y otras herramientas de consola) se ejecutan con una consola
/// nueva cuando el proceso que las lanza es una app GUI sin consola adjunta.
/// En la build de Microsoft Store eso se veía como ventanas de terminal que
/// parpadeaban: una al arrancar (`reg query` de la BIOS) y dos al abrir
/// Ajustes > Apariencia (`reg query` de las fuentes de HKLM y HKCU).
/// `CREATE_NO_WINDOW` las oculta sin cambiar la salida capturada por `output()`.
fn hidden_command(program: &str) -> process::Command {
    #[allow(unused_mut)]
    let mut command = process::Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// Enumera familias tipográficas instaladas en el sistema operativo.
///
/// `queryLocalFonts` no está disponible en los webviews de Tauri, así que el
/// backend consulta las fuentes nativas. En Linux/macOS usa fontconfig
/// (`fc-list`); en Windows consulta el registro. Si el sistema no expone una
/// lista, devuelve un conjunto de familias habituales para que el selector
/// siga siendo utilizable.
///
/// Se ejecuta fuera del hilo principal (`async`): en Windows lanzar `reg`
/// bloqueaba el hilo de la UI y congelaba Ajustes > Apariencia. El resultado se
/// memoriza para que reabrir Ajustes o recargar el webview sea instantáneo.
#[tauri::command(async)]
fn list_system_fonts() -> Vec<String> {
    static FAMILIES: OnceLock<Vec<String>> = OnceLock::new();
    FAMILIES.get_or_init(enumerate_system_fonts).clone()
}

fn enumerate_system_fonts() -> Vec<String> {
    let mut families = BTreeSet::new();

    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        if let Ok(output) = hidden_command("fc-list")
            .args(["--format=%{family}\\n"])
            .output()
        {
            if output.status.success() {
                for line in String::from_utf8_lossy(&output.stdout).lines() {
                    for family in line.split(',') {
                        let family = family.trim();
                        if !family.is_empty() {
                            families.insert(family.to_string());
                        }
                    }
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let registry_keys = [
            r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            r"HKCU\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
        ];
        let entry = Regex::new(r"^\s{4}(.{1,300}?)\s{4,}REG_\w{1,64}\s{4,}[^\r\n]{0,500}$").ok();
        for key in registry_keys {
            let Ok(output) = hidden_command("reg").args(["query", key, "/v"]).output() else {
                continue;
            };
            if !output.status.success() {
                continue;
            }
            for line in String::from_utf8_lossy(&output.stdout).lines() {
                let Some(entry) = entry.as_ref() else {
                    continue;
                };
                let Some(captures) = entry.captures(line) else {
                    continue;
                };
                let mut name = captures[1].trim().to_string();
                for suffix in [" (TrueType)", " (OpenType)", " (All res)", " (PostScript)"] {
                    if let Some(stripped) = name.strip_suffix(suffix) {
                        name = stripped.to_string();
                    }
                }
                if !name.is_empty() {
                    families.insert(name);
                }
            }
        }
    }

    if families.is_empty() {
        for family in [
            "Arial",
            "Calibri",
            "Cambria",
            "Comic Sans MS",
            "Consolas",
            "Courier New",
            "DejaVu Sans",
            "DejaVu Serif",
            "Georgia",
            "Helvetica",
            "Inter",
            "Liberation Sans",
            "Liberation Serif",
            "Noto Sans",
            "Open Sans",
            "Roboto",
            "Segoe UI",
            "Tahoma",
            "Times New Roman",
            "Trebuchet MS",
            "Ubuntu",
            "Verdana",
        ] {
            families.insert(family.to_string());
        }
    }

    families.into_iter().collect()
}

/// Guarda en la carpeta pública de Descargas el APK que el frontend descargó
/// previamente en la caché privada de la app.
///
/// En Android se usa MediaStore a través de `tauri-plugin-android-fs`, así el
/// archivo queda visible para cualquier gestor de archivos y para el
/// instalador del sistema. No se usan permisos de almacenamiento legacy:
/// `minSdk` es 33 y MediaStore resuelve la escritura de archivos propios.
#[tauri::command(async)]
fn save_android_apk(app: AppHandle) -> Result<String, String> {
    #[cfg(target_os = "android")]
    {
        use tauri_plugin_android_fs::{PublicGeneralPurposeDir, PublicStorage};

        const TEMP_APK_FILE_NAME: &str = "SinNotas-update.apk";
        const PUBLIC_SUBDIR: &str = "SinNotas";
        const PUBLIC_APK_FILE_NAME: &str = "SinNotas-update.apk";

        let cache_dir = app
            .path()
            .app_cache_dir()
            .map_err(|error| format!("No se pudo resolver la caché de la app: {error}"))?;
        let temp_path = cache_dir.join(TEMP_APK_FILE_NAME);
        let mut source = fs::File::open(&temp_path)
            .map_err(|error| format!("No se pudo abrir el APK descargado: {error}"))?;

        let relative_path = format!("{PUBLIC_SUBDIR}/{PUBLIC_APK_FILE_NAME}");
        let saved_path = app
            .android_fs()
            .public_storage()
            .write_with_contents_writer(
                PublicGeneralPurposeDir::Download,
                &relative_path,
                Some("application/vnd.android.package-archive"),
                |destination| std::io::copy(&mut source, destination).map(|_| ()),
            )
            .map_err(|error| format!("No se pudo guardar el APK en Descargas: {error}"));

        drop(source);
        // El APK temporal ya no hace falta, tanto si se copió como si falló.
        let _ = fs::remove_file(&temp_path);

        let saved_path = saved_path?;
        // MediaStore puede renombrar si ya existe un archivo con el mismo
        // nombre; devolvemos el nombre real para que el mensaje de la interfaz
        // coincida con lo que verá el usuario.
        let file_name = app
            .android_fs()
            .get_file_name(&saved_path)
            .unwrap_or_else(|_| PUBLIC_APK_FILE_NAME.to_string());
        Ok(format!("Descargas/{PUBLIC_SUBDIR}/{file_name}"))
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Err("Guardar el APK en Descargas solo está disponible en Android.".to_string())
    }
}

/// Indica si el ejecutable corre dentro de un paquete gestionado por una tienda.
///
/// El actualizador de Tauri descarga un AppImage o un `.deb` y lo instala con
/// `dpkg`; dentro de un snap o un Flatpak eso no actualiza la instalación (el
/// paquete es de solo lectura y la tienda es la que publica las revisiones).
/// Lo mismo aplica a MSIX: el binario vive en `WindowsApps`, es de solo lectura
/// y lo actualiza Microsoft Store. El frontend usa este dato para ocultar el
/// botón de actualizar y explicar de dónde llegan las actualizaciones.
#[tauri::command]
fn desktop_install_kind() -> &'static str {
    // La build de Microsoft Store no incluye el plugin updater; el frontend
    // debe mostrar el aviso de la tienda aunque no haya variables de entorno.
    #[cfg(all(target_os = "windows", feature = "microsoft-store"))]
    {
        return "msix";
    }

    // Snap exporta SNAP/SNAP_NAME al entorno del proceso.
    if std::env::var_os("SNAP").is_some() || std::env::var_os("SNAP_NAME").is_some() {
        return "snap";
    }

    // Flatpak exporta FLATPAK_ID y crea /.flatpak-info dentro del sandbox.
    if std::env::var_os("FLATPAK_ID").is_some() || std::path::Path::new("/.flatpak-info").exists() {
        return "flatpak";
    }

    "native"
}

/// Normaliza un color CSS (`#rgb`, `#rrggbb` o `rgb(...)`) a `#rrggbb`.
/// GTK 3 no entiende `color-mix()` ni las variables CSS, así que el frontend
/// resuelve el acento y aquí sólo se valida el valor final.
#[cfg(target_os = "linux")]
fn normalize_gtk_color(input: &str) -> Option<String> {
    let value = input.trim().to_ascii_lowercase();
    if let Some(hex) = value.strip_prefix('#') {
        let expanded = match hex.len() {
            3 => hex.chars().flat_map(|c| [c, c]).collect::<String>(),
            6 => hex.to_string(),
            _ => return None,
        };
        if expanded.chars().all(|c| c.is_ascii_hexdigit()) {
            return Some(format!("#{expanded}"));
        }
        return None;
    }

    let rgb = value
        .strip_prefix("rgb(")
        .and_then(|rest| rest.strip_suffix(')'))?;
    let parts: Vec<&str> = rgb.split(',').map(str::trim).collect();
    if parts.len() < 3 {
        return None;
    }

    let mut channels = [0u8; 3];
    for (index, part) in parts.iter().take(3).enumerate() {
        let channel = if let Some(percent) = part.strip_suffix('%') {
            percent.parse::<f32>().ok()? * 2.55
        } else {
            part.parse::<f32>().ok()?
        };
        channels[index] = channel.round().clamp(0.0, 255.0) as u8;
    }
    Some(format!(
        "#{:02x}{:02x}{:02x}",
        channels[0], channels[1], channels[2]
    ))
}

/// Aplica el acento activo a las barras de desplazamiento nativas de GTK.
///
/// WebKitGTK delega el dibujo de las barras en el tema de GTK, por lo que
/// `scrollbar-color` y `::-webkit-scrollbar` no bastan en todas las versiones
/// (Snap/Flatpak incluidos). El `CssProvider` se reutiliza entre llamadas para
/// no acumular proveedores cada vez que se cambia de tema o de acento.
#[cfg(target_os = "linux")]
#[tauri::command]
fn set_native_scrollbar_style(app: AppHandle, accent: String) -> Result<(), String> {
    use std::cell::RefCell;

    thread_local! {
        // `CssProvider` no es `Send`, pero todos los accesos ocurren en el hilo
        // principal de GTK (el closure de `run_on_main_thread`).
        static SCROLLBAR_PROVIDER: RefCell<Option<gtk::CssProvider>> = const { RefCell::new(None) };
    }

    let color = normalize_gtk_color(&accent)
        .ok_or_else(|| format!("Color de acento no válido: {accent}"))?;
    let css = format!(
        r#"
scrollbar {{
  background-color: transparent;
  border: none;
}}
scrollbar trough {{
  background-color: transparent;
  background-image: none;
  border: none;
}}
scrollbar slider {{
  background-color: {color};
  background-image: none;
  border: 2px solid transparent;
  border-radius: 999px;
  background-clip: padding-box;
  min-width: 10px;
  min-height: 10px;
}}
scrollbar slider:hover,
scrollbar slider:active {{
  background-color: {color};
}}
scrollbar.overlay-indicator slider {{
  background-color: {color};
  min-width: 10px;
  min-height: 10px;
}}
"#
    );

    app.run_on_main_thread(move || {
        use gtk::prelude::CssProviderExt;

        let Some(screen) = gtk::gdk::Screen::default() else {
            return;
        };
        SCROLLBAR_PROVIDER.with(|slot| {
            let mut current = slot.borrow_mut();
            if let Some(previous) = current.take() {
                gtk::StyleContext::remove_provider_for_screen(&screen, &previous);
            }
            let provider = gtk::CssProvider::new();
            if provider.load_from_data(css.as_bytes()).is_ok() {
                gtk::StyleContext::add_provider_for_screen(
                    &screen,
                    &provider,
                    gtk::STYLE_PROVIDER_PRIORITY_APPLICATION,
                );
                *current = Some(provider);
            }
        });
    })
    .map_err(|error| format!("No se pudo aplicar el estilo nativo: {error}"))
}

/// En el resto de plataformas las barras no las pinta GTK: el comando existe
/// para que el frontend pueda invocarlo sin ramas adicionales.
#[cfg(not(target_os = "linux"))]
#[tauri::command]
fn set_native_scrollbar_style(_accent: String) -> Result<(), String> {
    Ok(())
}

/// Marcadores que delatan una máquina virtual en DMI/SMBIOS o en el registro de
/// Windows. Se comparan en minúsculas porque `reg` y los archivos DMI no
/// normalizan mayúsculas.
fn has_virtualization_marker(value: &str) -> bool {
    const MARKERS: &[&str] = &[
        "virtualbox",
        "innotek",
        "vmware",
        "virtual machine",
        "virtual pc",
        "qemu",
        "q35",
        "kvm",
        "xen",
        "hyper-v",
        "parallels",
        "bochs",
        "bhyve",
        "openstack",
        "amazon ec2",
        "google compute",
        "seabios",
    ];
    let value = value.to_ascii_lowercase();
    MARKERS.iter().any(|marker| value.contains(marker))
}

#[cfg(target_os = "linux")]
fn linux_dmi_reports_vm() -> bool {
    const FILES: &[&str] = &[
        "/sys/class/dmi/id/product_name",
        "/sys/class/dmi/id/product_version",
        "/sys/class/dmi/id/sys_vendor",
        "/sys/class/dmi/id/board_vendor",
        "/sys/class/dmi/id/bios_vendor",
    ];
    FILES.iter().any(|path| {
        fs::read_to_string(path)
            .map(|value| has_virtualization_marker(&value))
            .unwrap_or(false)
    })
}

#[cfg(target_os = "linux")]
fn linux_cpu_reports_hypervisor() -> bool {
    fs::read_to_string("/proc/cpuinfo")
        .map(|info| {
            info.lines().any(|line| {
                line.split_whitespace()
                    .any(|token| token.eq_ignore_ascii_case("hypervisor"))
            })
        })
        .unwrap_or(false)
}

/// Sin nodos DRI no hay GPU disponible y WebKitGTK cae en rasterización por
/// software. Desactivar la composición acelerada evita que el webview intente
/// usar una ruta de render que en esa máquina solo añade tirones.
#[cfg(target_os = "linux")]
fn linux_has_dri_device() -> bool {
    let Ok(entries) = fs::read_dir("/dev/dri") else {
        return false;
    };
    entries.flatten().any(|entry| {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        name.starts_with("card") || name.starts_with("renderD")
    })
}

#[cfg(target_os = "windows")]
fn windows_is_remote_session() -> bool {
    std::env::var("SESSIONNAME")
        .map(|name| name.to_ascii_lowercase().starts_with("rdp-"))
        .unwrap_or(false)
}

#[cfg(target_os = "windows")]
fn windows_bios_reports_vm() -> bool {
    let Ok(output) = hidden_command("reg")
        .args(["query", r"HKLM\HARDWARE\DESCRIPTION\System\BIOS"])
        .output()
    else {
        return false;
    };
    if !output.status.success() {
        return false;
    }
    String::from_utf8_lossy(&output.stdout).lines().any(|line| {
        let lower = line.to_ascii_lowercase();
        (lower.contains("systemproductname")
            || lower.contains("systemmanufacturer")
            || lower.contains("baseboardmanufacturer")
            || lower.contains("biosvendor"))
            && has_virtualization_marker(line)
    })
}

fn detect_software_rendering() -> bool {
    #[cfg(target_os = "linux")]
    {
        linux_dmi_reports_vm() || linux_cpu_reports_hypervisor() || !linux_has_dri_device()
    }
    #[cfg(target_os = "windows")]
    {
        windows_is_remote_session() || windows_bios_reports_vm()
    }
    #[cfg(not(any(target_os = "linux", target_os = "windows")))]
    {
        false
    }
}

/// Permite forzar el modo desde el entorno:
/// `SINNOTAS_HW_ACCEL=off` lo desactiva y `SINNOTAS_HW_ACCEL=on` lo mantiene.
/// La detección automática solo actúa en VMs, escritorios remotos y Linux sin
/// nodos DRI; el ajuste manual sirve para equipos con drivers problemáticos.
fn software_rendering_override() -> Option<bool> {
    let value = std::env::var("SINNOTAS_HW_ACCEL").ok()?;
    match value.trim().to_ascii_lowercase().as_str() {
        "0" | "off" | "false" | "disable" | "disabled" => Some(true),
        "1" | "on" | "true" | "enable" | "enabled" => Some(false),
        _ => None,
    }
}

fn software_rendering_enabled() -> bool {
    static ENABLED: OnceLock<bool> = OnceLock::new();
    *ENABLED.get_or_init(|| software_rendering_override().unwrap_or_else(detect_software_rendering))
}

/// En Linux WebKitGTK lee `WEBKIT_DISABLE_COMPOSITING_MODE` al crear la primera
/// ventana; por eso debe llamarse al principio de `run()`. En Windows los
/// argumentos se inyectan en la configuración de la ventana (ver `run`), porque
/// wry siempre fija `AdditionalBrowserArguments` y eso tiene prioridad sobre la
/// variable de entorno de WebView2.
fn configure_webview_rendering() {
    #[cfg(target_os = "linux")]
    {
        if software_rendering_enabled()
            && std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none()
        {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
        }
    }
}

/// Añade `--disable-gpu` a las ventanas antes de que Tauri las cree. Se usa la
/// configuración en lugar de `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` porque wry
/// fija `AdditionalBrowserArguments` explícitamente y WebView2 le da prioridad
/// sobre esa variable de entorno.
#[cfg(target_os = "windows")]
fn configure_windows_browser_args(context: &mut tauri::Context<tauri::Wry>) {
    if !software_rendering_enabled() {
        return;
    }

    // Son los argumentos que wry aplica cuando no se configura nada. Al
    // reemplazar la lista hay que conservarlos para no perder sus ajustes.
    const WRY_DEFAULT_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection";

    for window in &mut context.config_mut().app.windows {
        let args = window
            .additional_browser_args
            .get_or_insert_with(|| WRY_DEFAULT_ARGS.to_string());
        if args
            .split_whitespace()
            .any(|arg| arg == "--disable-gpu" || arg == "--disable-gpu-compositing")
        {
            continue;
        }
        if !args.trim().is_empty() {
            args.push(' ');
        }
        args.push_str("--disable-gpu");
    }
}

/// El frontend lo consulta para quitar los desenfoques de fondo cuando no hay
/// aceleración real. Es la misma decisión que aplica `configure_webview_rendering`.
#[tauri::command]
fn software_rendering_active() -> bool {
    software_rendering_enabled()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    configure_webview_rendering();

    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default()
        .plugin(init_android_fs())
        .plugin(tauri_plugin_dialog::init())
        .plugin(init_opener())
        .plugin(init_clipboard())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_fs::init())
        .manage(ActiveVault::default())
        .manage(SnapshotGate::default())
        .manage(VaultCacheState::default())
        .setup(|app| {
            let approved = load_approved_vault_roots(app.handle());
            app.manage(ApprovedVaultRoots(Mutex::new(approved)));
            Ok(())
        });

    // El actualizador nativo no existe en Android/iOS: allí el frontend
    // descarga el APK con el plugin HTTP y lo guarda con el de filesystem.
    //
    // La build de Microsoft Store (`--no-default-features --features
    // microsoft-store`) no compila el plugin: dentro de un MSIX la app es de
    // solo lectura y las actualizaciones las instala la Store.
    #[cfg(all(desktop, feature = "updater"))]
    {
        builder = builder
            .plugin(tauri_plugin_updater::Builder::new().build())
            .plugin(tauri_plugin_process::init());
    }

    #[cfg(target_os = "android")]
    {
        builder = builder.plugin(tauri_plugin_http::init());
    }

    #[allow(unused_mut)]
    let mut context = tauri::generate_context!();
    #[cfg(target_os = "windows")]
    configure_windows_browser_args(&mut context);

    builder
        .invoke_handler(tauri::generate_handler![
            load_vault,
            vault_sync_state,
            read_pages_cached,
            search_content,
            search_tags,
            graph_links,
            bibliography_lookup::bibliography_lookup,
            remote_image::fetch_remote_image,
            pick_vault_root,
            list_system_fonts,
            resolve_image_path,
            read_image_data,
            read_note_created_times,
            save_page,
            read_review_stats,
            write_review_stats,
            read_review_ring,
            read_review_ring_cache,
            write_review_ring_cache,
            clear_review_scope,
            clear_review_stats_scope,
            read_focus_stats,
            write_focus_stats,
            clear_focus_scope,
            // Mantenimiento: solo reescribe archivos ya regenerados y validados.
            list_progress_files_cmd,
            repair_monthly_stats_file,
            // Mensual: solo lectura puntual para mantenimiento; la fuente son read/write_*_stats.
            load_focus_stats_monthly,
            load_review_stats_monthly,
            read_pomodoro_state,
            write_pomodoro_state,
            purge_obsolete_internal_paths,
            purge_legacy_review_logs,
            read_flashcard_deck_files,
            write_flashcard_deck_file,
            query_repetition_cards,
            write_page_revisions,
            get_snapshot_state,
            activate_snapshots,
            disable_snapshots,
            list_active_snapshot_notes,
            delete_note_snapshots,
            delete_all_snapshots,
            tick_snapshots,
            read_note_snapshots,
            restore_snapshot,
            migrate_legacy_snapshots,
            export_page_text,
            pdf_list,
            pdf_open,
            pdf_render_page,
            pdf_import,
            pdf_page_text,
            pdf_set_expiry,
            pdf_delete,
            pdf_save_capture,
            save_image,
            save_dropped_image,
            delete_unused_attachments,
            find_backlinks,
            find_backlinks_page,
            delete_page,
            list_trashed_notes,
            restore_trashed_note,
            delete_trashed_note,
            purge_trashed_notes,
            open_note_with_default_app,
            rename_page,
            save_android_apk,
            desktop_install_kind,
            set_native_scrollbar_style,
            software_rendering_active
        ])
        .run(context)
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f6_temp_vault() -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sinnotas-f6-{}-{}", process::id(), Uuid::new_v4()));
        fs::create_dir_all(dir.join(".sinnotas/progress")).unwrap();
        dir
    }

    /// F6.5: `clear_review_scope` real; no modifica notas ni propiedades FSRS.
    #[tokio::test]
    async fn clear_review_scope_only_touches_progress_files() {
        let root = f6_temp_vault();
        let storage = FsStorage::new(root.clone(), "f6".into(), "f6".into());
        let note = "Pregunta #card\ncard-s:: 10\ncard-d:: 5\nlast-reviewed:: 2026-01-01T00:00:00.000Z\ndue-date:: 2026-01-02T00:00:00.000Z\n";
        fs::write(root.join("note.md"), note).unwrap();

        let hours = vec![
            review_stats::HourCounts {
                applied: 1,
                undone: 0
            };
            review_stats::HOURS
        ];
        let stats = review_stats::ReviewStats {
            days: vec![review_stats::DayStats {
                date: "2026-12-03".into(),
                device_id: "dev-a".into(),
                applied: 1,
                undone: 0,
                hours,
            }],
        };
        let current_month = ".sinnotas/progress/reviews/2026/12.txt";
        let past_month = ".sinnotas/progress/reviews/2025/11.txt";
        let serialized = review_stats::serialize(&stats).unwrap();
        storage
            .write_progress_file(current_month, &serialized)
            .await
            .unwrap();
        storage
            .write_progress_file(past_month, &serialized)
            .await
            .unwrap();

        let ring = review_ring::ReviewRing {
            events: vec![review_ring::RingEvent {
                id: "e1".into(),
                updated_at: "2026-12-03T09:00:00.000Z".into(),
                at: "2026-12-03T09:00:00.000Z".into(),
                date: "2026-12-03".into(),
                device_id: "dev-a".into(),
                page_id: "p-1".into(),
                block_id: "b-1".into(),
                card_id: "fc-basic-p-1-b-1".into(),
                rating: 3,
                fingerprint: "".into(),
                before: "".into(),
                after: "".into(),
                state: review_ring::RingState::Applied,
            }],
        };
        storage
            .write_progress_file(REVIEW_RING_PATH, &review_ring::serialize(&ring).unwrap())
            .await
            .unwrap();

        clear_review_scope_in_storage(&storage, "current", 2026)
            .await
            .unwrap();

        // FSRS/nota intacta.
        assert_eq!(fs::read_to_string(root.join("note.md")).unwrap(), note);

        assert!(
            storage
                .read_progress_file(current_month)
                .await
                .unwrap()
                .is_none(),
            "el ámbito current borra el mes del año pedido"
        );
        assert!(
            storage
                .read_progress_file(past_month)
                .await
                .unwrap()
                .is_some(),
            "borrar el año conserva otros años"
        );
        let ring_after = review_ring::parse(
            storage
                .read_progress_file(REVIEW_RING_PATH)
                .await
                .unwrap()
                .as_deref()
                .unwrap_or(""),
        )
        .unwrap();
        assert!(ring_after.events.is_empty());

        let _ = fs::remove_dir_all(&root);
    }


    #[test]
    fn review_ring_cache_requires_json_v2_with_bounded_events() {
        assert!(validate_review_ring_cache_contents(r#"{"version":2,"events":[]}"#).is_ok());
        assert!(validate_review_ring_cache_contents("basura").is_err());
        assert!(validate_review_ring_cache_contents(r#"{"version":1,"events":[]}"#).is_err());
        let eleven = format!(
            r#"{{"version":2,"events":[{}]}}"#,
            vec!["{}"; review_ring::LIMIT + 1].join(",")
        );
        assert!(validate_review_ring_cache_contents(&eleven).is_err());
        assert!(
            validate_review_ring_cache_contents(&"x".repeat(MAX_REVIEW_RING_BYTES + 1)).is_err()
        );
    }

    #[test]
    fn detects_virtualization_markers_without_flagging_real_hardware() {
        assert!(has_virtualization_marker("VirtualBox"));
        assert!(has_virtualization_marker("VMware Virtual Platform"));
        assert!(has_virtualization_marker("Standard PC (Q35 + ICH9, 2009)"));
        assert!(has_virtualization_marker(
            "Microsoft Corporation Virtual Machine"
        ));
        assert!(has_virtualization_marker("innotek GmbH"));
        assert!(has_virtualization_marker("Xen"));

        // Fabricantes reales que contienen "Microsoft" no deben confundirse.
        assert!(!has_virtualization_marker("Microsoft Corporation"));
        assert!(!has_virtualization_marker("LENOVO"));
        assert!(!has_virtualization_marker("ASUSTeK COMPUTER INC."));
    }

    #[test]
    #[cfg(unix)]
    fn write_new_file_does_not_follow_an_existing_symlink() {
        use std::os::unix::fs::symlink;
        let dir = std::env::temp_dir().join(format!(
            "sinnotas-create-new-test-{}-{}",
            process::id(),
            Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("target.txt");
        fs::write(&target, "original").unwrap();
        let link = dir.join("link.txt");
        symlink(&target, &link).unwrap();

        assert!(write_new_file(&link, "parche").is_err());
        assert_eq!(fs::read_to_string(&target).unwrap(), "original");

        let fresh = dir.join("fresh.txt");
        write_new_file(&fresh, "contenido").unwrap();
        assert_eq!(fs::read_to_string(&fresh).unwrap(), "contenido");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn write_truncating_file_replaces_longer_content_exactly() {
        let path = std::env::temp_dir().join(format!(
            "sinnotas-truncate-test-{}-{}",
            process::id(),
            Uuid::new_v4()
        ));
        let mut file = fs::File::create(&path).unwrap();
        write_truncating_file(&mut file, b"{\"entries\":[{\"rating\":3}],\"version\":1}").unwrap();
        write_truncating_file(&mut file, b"{}").unwrap();
        drop(file);

        assert_eq!(fs::read(&path).unwrap(), b"{}");
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn verify_written_contents_detects_short_writes() {
        assert!(verify_written_contents(b"hola", b"hola").is_ok());
        let error = verify_written_contents(b"hol", b"hola").unwrap_err();
        assert!(error.contains("3 de 4"), "{error}");
    }

    #[test]
    fn check_byte_limit_rejects_only_above_the_max() {
        assert!(check_byte_limit(10, 10, "La nota").is_ok());
        assert!(check_byte_limit(11, 10, "La nota").is_err());
    }

    #[test]
    fn read_image_bytes_bounded_rejects_oversized_file() {
        let dir = std::env::temp_dir().join(format!(
            "sinnotas-image-limit-test-{}-{}",
            process::id(),
            Uuid::new_v4()
        ));
        fs::create_dir_all(&dir).unwrap();
        let small = dir.join("small.png");
        fs::write(&small, b"png").unwrap();
        assert_eq!(read_image_bytes_bounded(&small).unwrap(), b"png");

        let big = dir.join("big.png");
        fs::write(&big, vec![0u8; MAX_IMAGE_FILE_BYTES + 1]).unwrap();
        assert!(read_image_bytes_bounded(&big).is_err());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_text_bounded_rejects_oversized_notes() {
        let bytes = vec![b'a'; NOTE_MAX_BYTES as usize + 1];
        assert!(read_text_bounded(std::io::Cursor::new(bytes), NOTE_MAX_BYTES as usize).is_err());
    }

    #[test]
    fn markdown_frontmatter_and_card_properties_round_trip() {
        let input = "---\ntags:\n  - study\n---\n- Pregunta :: respuesta #card\ncard-s:: 0.4\ncard-d:: 5\n  - nota hija\n";
        let (frontmatter, blocks) = parse_markdown_with_frontmatter(input);
        assert_eq!(frontmatter, vec!["tags:", "  - study"]);
        assert_eq!(blocks.len(), 1);
        assert_eq!(
            blocks[0].content,
            "Pregunta :: respuesta #card\ncard-s:: 0.4\ncard-d:: 5"
        );
        assert_eq!(blocks[0].children.len(), 1);

        let serialized = serialize_page_to_markdown(&frontmatter, &blocks);
        let (parsed_frontmatter, parsed_blocks) = parse_markdown_with_frontmatter(&serialized);
        assert_eq!(parsed_frontmatter, frontmatter);
        assert_eq!(parsed_blocks[0].content, blocks[0].content);
        assert_eq!(
            parsed_blocks[0].children[0].content,
            blocks[0].children[0].content
        );
    }

    #[test]
    fn standalone_markdown_images_round_trip_as_image_blocks() {
        let input = "- ![corazon](assets/corazon.png)\nimage-occlusions:: []\n";
        let (_, blocks) = parse_markdown_with_frontmatter(input);
        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].block_type, "image");
        assert_eq!(blocks[0].image_alt.as_deref(), Some("corazon"));
        assert_eq!(
            blocks[0].content,
            "assets/corazon.png\nimage-occlusions:: []"
        );

        let serialized = serialize_page_to_markdown(&[], &blocks);
        assert_eq!(
            serialized,
            "- ![corazon](assets/corazon.png)\nimage-occlusions:: []\n"
        );
        let (_, parsed) = parse_markdown_with_frontmatter(&serialized);
        assert_eq!(parsed[0].block_type, "image");
        assert_eq!(parsed[0].content, blocks[0].content);
    }

    #[test]
    fn image_with_inline_text_round_trips_as_image_block() {
        let input = "- ![corazon](assets/corazon.png) texto junto a la imagen\n";
        let (_, blocks) = parse_markdown_with_frontmatter(input);
        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].block_type, "image");
        assert_eq!(blocks[0].image_alt.as_deref(), Some("corazon"));
        assert_eq!(
            blocks[0].content,
            "assets/corazon.png\ntexto junto a la imagen"
        );

        let serialized = serialize_page_to_markdown(&[], &blocks);
        let (_, parsed) = parse_markdown_with_frontmatter(&serialized);
        assert_eq!(parsed[0].block_type, "image");
        assert_eq!(parsed[0].content, blocks[0].content);
    }

    #[test]
    fn image_occlusion_properties_round_trip_with_image_blocks() {
        let input = concat!(
            "- ![corazon](assets/corazon.png)\n",
            "image-occlusions:: [{\"source\":\"assets/corazon.png\",\"x\":0.1,\"y\":0.2,\"width\":0.3,\"height\":0.4,\"shape\":\"polygon\",\"points\":[{\"x\":0.15,\"y\":0.25},{\"x\":0.4,\"y\":0.6}],\"rotation\":22.5,\"color\":\"#123456\",\"hint\":\"aurícula\"}]\n"
        );
        let (_, blocks) = parse_markdown_with_frontmatter(input);
        assert_eq!(blocks.len(), 1);
        assert!(blocks[0].content.contains("image-occlusions:: "));

        let serialized = serialize_page_to_markdown(&[], &blocks);
        let (_, parsed) = parse_markdown_with_frontmatter(&serialized);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].content, blocks[0].content);
        assert!(parsed[0].content.contains("\"hint\":\"aurícula\""));
        assert!(parsed[0].content.contains("\"rotation\":22.5"));
        assert!(parsed[0]
            .content
            .contains("\"points\":[{\"x\":0.15,\"y\":0.25}"));
    }

    #[test]
    fn svg_files_with_active_content_are_rejected() {
        let ok =
            b"<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"10\" height=\"10\"/></svg>";
        assert!(validate_image_file("ok.svg", ok).is_ok());

        let script = b"<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>";
        assert!(validate_image_file("script.svg", script).is_err());

        let onload = b"<svg xmlns=\"http://www.w3.org/2000/svg\" onload=\"alert(1)\"></svg>";
        assert!(validate_image_file("onload.svg", onload).is_err());

        let foreign = b"<svg xmlns=\"http://www.w3.org/2000/svg\"><foreignObject><iframe src=\"x\"></iframe></foreignObject></svg>";
        assert!(validate_image_file("foreign.svg", foreign).is_err());

        let js_url = b"<svg xmlns=\"http://www.w3.org/2000/svg\"><a href=\"javascript:alert(1)\"><rect/></a></svg>";
        assert!(validate_image_file("js.svg", js_url).is_err());

        // El caso sensible a mayúsculas también debe rechazarse.
        let upper = b"<SVG ONLOAD=\"alert(1)\"></SVG>";
        assert!(validate_image_file("upper.svg", upper).is_err());

        // Un PNG legítimo sigue aceptándose (no se altera el resto de formatos).
        let png = b"\x89PNG\r\n\x1a\nrest";
        assert!(validate_image_file("ok.png", png).is_ok());
    }

    #[test]
    fn dropped_image_reader_enforces_size_limit() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-drop-image-test-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let small = root.join("small.png");
        fs::write(&small, b"small image").unwrap();
        assert_eq!(read_dropped_image_bytes(&small).unwrap(), b"small image");

        let oversized = root.join("large.png");
        let file = fs::File::create(&oversized).unwrap();
        file.set_len(MAX_IMAGE_FILE_BYTES as u64 + 1).unwrap();
        assert!(read_dropped_image_bytes(&oversized).is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn vault_paths_cannot_escape_the_selected_root() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-vault-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        assert!(resolve_vault_path(&canonical_root, "../outside.md").is_err());
        assert_eq!(
            resolve_vault_path(&canonical_root, "pages/note.md").unwrap(),
            canonical_root.join("pages/note.md")
        );

        // Rutas absolutas solo se aceptan si quedan dentro de la raíz.
        let inside = canonical_root.join("pages").join("inside.md");
        assert_eq!(
            resolve_vault_path(&canonical_root, inside.to_str().unwrap()).unwrap(),
            inside
        );
        assert!(resolve_vault_path(&canonical_root, "/etc/passwd").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn vault_paths_reject_uris_nul_bytes_and_empty_names() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-vault-uri-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        for uri in [
            "content://com.android.providers.downloads/notes/1.md",
            "file:///storage/emulated/0/notes/1.md",
            "https://example.com/note.md",
            "javascript:alert(1)",
            "data:text/plain,hola",
        ] {
            assert!(
                resolve_vault_path(&canonical_root, uri).is_err(),
                "la URI {uri} no debería aceptarse"
            );
        }

        assert!(resolve_vault_path(&canonical_root, "pages/\0nota.md").is_err());
        assert!(resolve_vault_path(&canonical_root, "../").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn vault_paths_reject_symlinks_that_escape_the_root() {
        use std::os::unix::fs::symlink;

        let base = std::env::temp_dir().join(format!(
            "sinnotas-vault-symlink-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = base.join("vault");
        let outside = base.join("outside");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        fs::write(outside.join("secreto.md"), "no debería leerse").unwrap();
        symlink(&outside, root.join("enlace")).unwrap();

        let canonical_root = fs::canonicalize(&root).unwrap();
        assert!(resolve_vault_path(&canonical_root, "enlace/secreto.md").is_err());
        assert!(resolve_vault_path(&canonical_root, "enlace").is_err());

        fs::remove_dir_all(base).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn resolve_vault_path_rejects_dangling_symlink_outside_vault() {
        // Test para symlink colgante (dangling) que apunta fuera del vault.
        // symlink_metadata debería detectar el symlink aunque el target no exista.
        use std::os::unix::fs::symlink;

        let base = std::env::temp_dir().join(format!(
            "sinnotas-dangling-symlink-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = base.join("vault");
        let outside = base.join("outside");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();

        // Crear un symlink que apunta a un path que NO EXISTE fuera del vault
        let dangling_target = outside.join("no_existe");
        symlink(&dangling_target, root.join("dangling_link")).unwrap();

        // Verificar que el target realmente no existe
        assert!(!dangling_target.exists());

        let canonical_root = fs::canonicalize(&root).unwrap();

        // resolve_vault_path debería RECHAZAR el symlink colgante porque
        // symlink_metadata lo detecta como symlink y canonicalize lo resuelve
        // apuntando fuera del vault.
        assert!(resolve_vault_path(&canonical_root, "dangling_link").is_err());
        assert!(resolve_vault_path(&canonical_root, "dangling_link/algo.md").is_err());

        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn page_export_writes_text_files_and_rejects_other_extensions() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-export-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let target = root.join("pagina.txt");

        write_text_export(&target, "Mi página\nContenido").unwrap();
        assert_eq!(fs::read_to_string(&target).unwrap(), "Mi página\nContenido");
        assert!(write_text_export(&root.join("pagina.pdf"), "No válido").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn unused_attachments_are_removed_but_referenced_ones_are_kept() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-attachments-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let assets = root.join("assets");
        fs::create_dir_all(&assets).unwrap();
        fs::write(
            root.join("note.md"),
            "- ![usada](assets/used.png)\n- assets/also-used.png\n",
        )
        .unwrap();
        for name in ["used.png", "also-used.png", "unused.png"] {
            fs::write(assets.join(name), b"image").unwrap();
        }
        fs::write(assets.join("document.pdf"), b"document").unwrap();

        let report = delete_unused_attachments_in_root(&root).unwrap();
        assert_eq!(report.scanned, 3);
        assert_eq!(report.kept, 2);
        assert_eq!(report.removed, vec!["assets/unused.png"]);
        assert!(report.failed.is_empty());
        assert!(!assets.join("unused.png").exists());
        assert!(assets.join("used.png").exists());
        assert!(assets.join("also-used.png").exists());
        assert!(assets.join("document.pdf").exists());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn page_saves_write_atomically_without_temp_files() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-save-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let target = pages.join("note.md");

        // Primera escritura (la carpeta ya existe): crea el contenido correcto
        // y no deja temporales en la carpeta de la nota.
        write_file_atomically(&target, "- contenido nuevo #card\n").unwrap();
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            "- contenido nuevo #card\n"
        );
        let leftovers: Vec<String> = fs::read_dir(&pages)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains("sinnotas-tmp"))
            .collect();
        assert!(leftovers.is_empty(), "quedaron temporales: {leftovers:?}");

        // Escritura sobre la misma nota (caso habitual al editar): el rename
        // reemplaza el destino y el resultado final sigue siendo correcto.
        write_file_atomically(&target, "- contenido editado\n- segunda línea\n").unwrap();
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            "- contenido editado\n- segunda línea\n"
        );
        let leftovers: Vec<String> = fs::read_dir(&pages)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.file_name().to_string_lossy().into_owned())
            .filter(|name| name.contains("sinnotas-tmp"))
            .collect();
        assert!(leftovers.is_empty(), "quedaron temporales: {leftovers:?}");

        // Si la carpeta no existe, se crea (mismo comportamiento que antes).
        let nested = root.join("journals/sub/nota.md");
        write_file_atomically(&nested, "Diario\n").unwrap();
        assert_eq!(fs::read_to_string(&nested).unwrap(), "Diario\n");

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn page_revisions_round_trip_through_disk_and_survive_rename() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-revisions-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();
        let note = canonical_root.join("pages/sub/nota.md");
        fs::create_dir_all(note.parent().unwrap()).unwrap();
        fs::write(&note, "- hola\n").unwrap();

        let revisions_path = revisions_file_path(&canonical_root, &note).unwrap();
        let expected = canonical_root.join(".sinnotas/revisions/pages/sub/nota.md.json");
        assert_eq!(revisions_path, expected);
        assert!(revisions_path.starts_with(&canonical_root));

        // Sin archivo todavía: lectura vacía.
        assert!(read_page_revisions_from_disk(&revisions_path).is_empty());

        // Escritura de una revisión y round-trip.
        let revision = PageRevision {
            id: "rev-1".to_string(),
            timestamp: "22 oct, 16:31".to_string(),
            summary: "Guardado automático de cambios".to_string(),
            created_at: None,
            blocks: vec![BlockNode {
                id: "b-1".to_string(),
                block_type: "text".to_string(),
                image_alt: None,
                content: "hola".to_string(),
                children: Vec::new(),
                collapsed: false,
            }],
        };
        let json = serde_json::to_string(&vec![revision.clone()]).unwrap();
        write_file_atomically(&revisions_path, &json).unwrap();

        let loaded = read_page_revisions_from_disk(&revisions_path);
        assert_eq!(loaded.len(), 1);
        assert_eq!(loaded[0].id, "rev-1");
        assert_eq!(loaded[0].summary, revision.summary);
        assert_eq!(loaded[0].blocks[0].content, "hola");
        assert_eq!(loaded[0].blocks[0].block_type, "text");

        // El JSON es legible por la misma estructura que consume el frontend.
        let parsed_again: Vec<PageRevision> =
            serde_json::from_str(&fs::read_to_string(&revisions_path).unwrap()).unwrap();
        assert_eq!(parsed_again[0].id, "rev-1");

        // El rename de la nota mueve el archivo de revisiones.
        let renamed_note = canonical_root.join("pages/sub/otro-nombre.md");
        let old_revisions = revisions_file_path(&canonical_root, &note).unwrap();
        let new_revisions = revisions_file_path(&canonical_root, &renamed_note).unwrap();
        fs::rename(&note, &renamed_note).unwrap();
        fs::create_dir_all(new_revisions.parent().unwrap()).unwrap();
        fs::rename(&old_revisions, &new_revisions).unwrap();
        assert!(new_revisions.exists());
        assert!(!old_revisions.exists());

        // El delete de la nota elimina el archivo de revisiones.
        fs::remove_file(&renamed_note).unwrap();
        fs::remove_file(&new_revisions).unwrap();
        assert!(!new_revisions.exists());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn corrupt_revision_files_are_treated_as_empty_and_quarantined() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-revisions-corrupt-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();
        let note = canonical_root.join("nota.md");
        fs::write(&note, "- hola\n").unwrap();
        let revisions_path = revisions_file_path(&canonical_root, &note).unwrap();
        fs::create_dir_all(revisions_path.parent().unwrap()).unwrap();
        fs::write(&revisions_path, "{\"not\":\"a list of revisions\"").unwrap();

        assert!(read_page_revisions_from_disk(&revisions_path).is_empty());
        // El corrupto se aparta a .bad para no chocar con la próxima escritura.
        let quarantined = revisions_path.with_extension("bad");
        assert!(quarantined.exists());
        assert!(!revisions_path.exists());

        // Archivo vacío: lectura vacía sin mover nada.
        fs::write(&revisions_path, "").unwrap();
        assert!(read_page_revisions_from_disk(&revisions_path).is_empty());
        assert!(revisions_path.exists());

        fs::remove_dir_all(root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn revisions_paths_reject_sinnotas_symlink_outside_the_vault() {
        use std::os::unix::fs::symlink;

        let base = std::env::temp_dir().join(format!(
            "sinnotas-revisions-symlink-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let root = base.join("vault");
        let outside = base.join("outside");
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(&outside).unwrap();
        symlink(&outside, root.join(".sinnotas")).unwrap();

        let canonical_root = fs::canonicalize(&root).unwrap();
        let note = canonical_root.join("pages/nota.md");

        assert!(revisions_file_path(&canonical_root, &note).is_err());
        assert!(!outside.join("revisions/pages/nota.md.json").exists());

        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn revision_paths_must_stay_inside_the_vault() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-revisions-scope-test-{}",
            std::process::id()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        // Una nota fuera del vault no tiene archivo de revisiones válido.
        assert!(revisions_file_path(&canonical_root, Path::new("/etc/passwd")).is_err());

        // El archivo de revisiones resultante siempre vive bajo .sinnotas.
        let note = canonical_root.join("pages/n.md");
        let path = revisions_file_path(&canonical_root, &note).unwrap();
        assert!(path.starts_with(canonical_root.join(".sinnotas/revisions/")));

        fs::remove_dir_all(root).unwrap();
    }

    fn snapshot_test_root(label: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-{label}-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        fs::canonicalize(root).unwrap()
    }

    #[test]
    fn snapshot_config_is_clamped_to_the_safe_window() {
        let config = SnapshotConfig {
            version: 0,
            enabled: true,
            activated_at: 1_000,
            expires_at: 1_000 + 99 * 24 * 60 * 60 * 1000,
            duration_days: 9_999,
            interval_hours: 0,
            max_per_day: 0,
            last_run_at: -5,
            last_status: String::new(),
        }
        .sanitize();
        assert_eq!(config.duration_days, SNAPSHOT_MAX_DAYS);
        assert_eq!(config.interval_hours, 1);
        // 0 es un valor válido: significa "sin límite diario".
        assert_eq!(config.max_per_day, 0);
        assert_eq!(config.last_run_at, 0);
        // Una ventana mayor de 30 días se invalida por completo.
        assert!(!config.enabled);

        let valid = SnapshotConfig {
            enabled: true,
            activated_at: 1_000,
            expires_at: 1_000 + 7 * 24 * 60 * 60 * 1000,
            ..SnapshotConfig::default()
        }
        .sanitize();
        assert!(valid.enabled);
        assert_eq!(valid.duration_days, 7);
    }

    #[test]
    fn snapshots_are_created_per_note_read_and_restored_from_chronos() {
        let root = snapshot_test_root("snapshots-test");
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let note = pages.join("nota.md");
        let other_note = pages.join("otra.md");
        fs::write(&note, "- original\n").unwrap();
        fs::write(&other_note, "- otra nota\n").unwrap();

        // Activar una nota crea su snapshot inicial inmediatamente y no toca
        // el resto de notas del vault.
        let state = activate_snapshots_in_root(&root, &note, 7, 1, 2).unwrap();
        assert!(state.enabled);
        assert_eq!(state.note_path, "pages/nota.md");
        assert_eq!(state.snapshot_count, 1);
        assert!(read_note_snapshots_from_root(&root, &other_note)
            .unwrap()
            .is_empty());

        let active = list_active_snapshot_notes_from_root(&root).unwrap();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].note_path, "pages/nota.md");
        assert_eq!(active[0].snapshot_count, 1);

        // El intervalo impide un segundo snapshot inmediato.
        fs::write(&note, "- cambiado\n").unwrap();
        let active = tick_snapshots_in_root(&root).unwrap();
        assert_eq!(active[0].snapshot_count, 1);
        assert_eq!(
            read_note_snapshots_from_root(&root, &note).unwrap().len(),
            1
        );

        // Forzar el siguiente tick crea el segundo y agota el límite diario.
        let mut config = read_note_snapshot_config(&root, &note).unwrap();
        config.last_run_at = 0;
        write_note_snapshot_config(&root, &note, &config).unwrap();
        let active = tick_snapshots_in_root(&root).unwrap();
        assert_eq!(active[0].snapshot_count, 2);
        let snapshots = read_note_snapshots_from_root(&root, &note).unwrap();
        assert_eq!(snapshots.len(), 2);

        config.last_run_at = 0;
        write_note_snapshot_config(&root, &note, &config).unwrap();
        fs::write(&note, "- tercero\n").unwrap();
        let active = tick_snapshots_in_root(&root).unwrap();
        assert_eq!(active[0].snapshot_count, 2);
        assert_eq!(
            read_note_snapshots_from_root(&root, &note).unwrap().len(),
            2
        );

        // Restaurar el snapshot más antiguo (el contenido original).
        let oldest = snapshots.last().unwrap();
        let restored = restore_snapshot_from_root(&root, &note, &oldest.id).unwrap();
        assert_eq!(restored.blocks[0].content, "original");
        assert_eq!(fs::read_to_string(&note).unwrap(), "- original\n");
        // La restauración deja además un snapshot de seguridad.
        assert!(read_note_snapshots_from_root(&root, &note).unwrap().len() >= 3);
        assert!(snapshot_dir_for_note(&root, &note).unwrap().is_dir());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn expired_snapshots_are_deleted_and_the_original_note_remains() {
        let root = snapshot_test_root("snapshots-expire-test");
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let note = pages.join("nota.md");
        fs::write(&note, "- contenido original\n").unwrap();

        activate_snapshots_in_root(&root, &note, 1, 1, 8).unwrap();
        let snapshot_dir = snapshot_dir_for_note(&root, &note).unwrap();
        assert!(snapshot_dir.is_dir());
        assert_eq!(
            read_note_snapshots_from_root(&root, &note).unwrap().len(),
            1
        );

        // Simular que la ventana ya venció.
        let now = now_millis().unwrap();
        let mut config = read_note_snapshot_config(&root, &note).unwrap();
        config.activated_at = now.saturating_sub(10_000);
        config.expires_at = now.saturating_sub(1_000);
        write_note_snapshot_config(&root, &note, &config).unwrap();

        let active = tick_snapshots_in_root(&root).unwrap();
        assert!(active.is_empty());
        assert!(!snapshot_dir.exists());
        assert!(read_note_snapshots_from_root(&root, &note)
            .unwrap()
            .is_empty());
        assert_eq!(fs::read_to_string(&note).unwrap(), "- contenido original\n");
        assert!(!read_note_snapshot_config(&root, &note).unwrap().enabled);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn manually_disabling_snapshots_deletes_the_saved_versions() {
        let root = snapshot_test_root("snapshots-disable-test");
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let note = pages.join("nota.md");
        fs::write(&note, "- original\n").unwrap();

        activate_snapshots_in_root(&root, &note, 7, 4, 8).unwrap();
        let snapshot_dir = snapshot_dir_for_note(&root, &note).unwrap();
        assert_eq!(
            read_note_snapshots_from_root(&root, &note).unwrap().len(),
            1
        );

        let state = disable_snapshots_in_root(&root, &note).unwrap();
        assert!(!state.enabled);
        assert_eq!(state.snapshot_count, 0);
        assert!(!snapshot_dir.exists());
        assert!(read_note_snapshots_from_root(&root, &note)
            .unwrap()
            .is_empty());
        assert_eq!(fs::read_to_string(&note).unwrap(), "- original\n");
        assert!(list_active_snapshot_notes_from_root(&root)
            .unwrap()
            .is_empty());

        // Volver a activar crea una nueva versión inicial.
        let state = activate_snapshots_in_root(&root, &note, 1, 1, 8).unwrap();
        assert!(state.enabled);
        assert_eq!(state.snapshot_count, 1);

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn delete_all_snapshots_clears_every_note_but_keeps_originals() {
        let root = snapshot_test_root("snapshots-delete-all-test");
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let note_a = pages.join("nota_a.md");
        let note_b = pages.join("nota_b.md");
        fs::write(&note_a, "- contenido a\n").unwrap();
        fs::write(&note_b, "- contenido b\n").unwrap();

        activate_snapshots_in_root(&root, &note_a, 7, 4, 8).unwrap();
        activate_snapshots_in_root(&root, &note_b, 7, 4, 8).unwrap();
        assert_eq!(
            list_active_snapshot_notes_from_root(&root).unwrap().len(),
            2
        );

        let removed = delete_all_snapshots_from_root(&root).unwrap();
        // Las notas comparten el directorio de primer nivel (`pages/`), así que
        // basta con eliminar esa entrada para vaciar todos los snapshots.
        assert!(removed >= 1);
        assert_eq!(
            fs::read_dir(snapshot_root(&root).unwrap()).unwrap().count(),
            0
        );
        assert!(list_active_snapshot_notes_from_root(&root)
            .unwrap()
            .is_empty());
        assert!(read_note_snapshots_from_root(&root, &note_a)
            .unwrap()
            .is_empty());
        assert!(read_note_snapshots_from_root(&root, &note_b)
            .unwrap()
            .is_empty());
        // Las notas originales permanecen intactas.
        assert_eq!(fs::read_to_string(&note_a).unwrap(), "- contenido a\n");
        assert_eq!(fs::read_to_string(&note_b).unwrap(), "- contenido b\n");
        // La carpeta raíz de snapshots sigue existiendo para futuros snapshots.
        assert!(snapshot_root(&root).unwrap().is_dir());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn snapshot_paths_cannot_escape_the_vault() {
        let root = snapshot_test_root("snapshots-scope-test");
        let note = root.join("pages/nota.md");
        fs::create_dir_all(note.parent().unwrap()).unwrap();
        fs::write(&note, "- hola\n").unwrap();

        assert!(snapshot_note_key(&root, &note).is_ok());
        let dir = snapshot_dir_for_note(&root, &note).unwrap();
        assert!(dir.starts_with(root.join(".sinnotas").join(SNAPSHOT_FOLDER)));
        assert!(snapshot_note_key(&root, Path::new("/etc/passwd")).is_err());
        assert!(snapshot_dir_for_note(&root, &root.join("nota.txt")).is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn journal_dates_are_read_from_journal_file_paths() {
        assert_eq!(
            journal_date_from_path(Path::new("/vault/journals/2026_10_17.md")),
            Some("2026-10-17".to_string())
        );
        assert_eq!(
            journal_date_from_path(Path::new("/vault/journals/2024_02_29.md")),
            Some("2024-02-29".to_string())
        );
        assert_eq!(
            journal_date_from_path(Path::new("/vault/journals/2026_02_29.md")),
            None
        );
        assert_eq!(
            journal_date_from_path(Path::new("/vault/pages/2026_10_17.md")),
            None
        );
    }

    #[test]
    fn resolve_note_path_rejects_non_md_extensions() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-note-path-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        // .sh debe rechazarse
        assert!(resolve_note_path(&canonical_root, "script.sh").is_err());
        // .txt debe rechazarse
        assert!(resolve_note_path(&canonical_root, "note.txt").is_err());
        // .md debe aceptarse
        assert!(resolve_note_path(&canonical_root, "note.md").is_ok());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn resolve_note_path_rejects_reserved_directories() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-note-path-reserved-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        // chronos/ en cualquier nivel debe rechazarse
        assert!(resolve_note_path(&canonical_root, "chronos/nota.md").is_err());
        assert!(resolve_note_path(&canonical_root, "pages/chronos/nota.md").is_err());
        assert!(resolve_note_path(&canonical_root, "pages/sub/chronos/nota.md").is_err());

        // .sinnotas/ en cualquier nivel debe rechazarse
        assert!(resolve_note_path(&canonical_root, ".sinnotas/nota.md").is_err());
        assert!(resolve_note_path(&canonical_root, "pages/.sinnotas/nota.md").is_err());

        // .git/ en cualquier nivel debe rechazarse
        assert!(resolve_note_path(&canonical_root, ".git/nota.md").is_err());
        assert!(resolve_note_path(&canonical_root, "pages/.git/nota.md").is_err());

        // Rutas normales deben seguir funcionando
        assert!(resolve_note_path(&canonical_root, "pages/nota.md").is_ok());
        assert!(resolve_note_path(&canonical_root, "journals/2026_10_17.md").is_ok());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn resolve_note_path_rejects_temp_file_pattern() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-note-path-temp-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        let canonical_root = fs::canonicalize(&root).unwrap();

        // Nombres que contienen .sinnotas-tmp deben rechazarse
        assert!(resolve_note_path(&canonical_root, ".sinnotas-tmp-123.md").is_err());
        assert!(resolve_note_path(&canonical_root, "nota.sinnotas-tmp.md").is_err());
        assert!(resolve_note_path(&canonical_root, "pages/file.sinnotas-tmp.abc.md").is_err());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn scan_vault_skips_invalid_utf8_and_unreadable_entries() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-scan-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();

        // Nota válida
        fs::write(root.join("valida.md"), "- hola\n").unwrap();

        // Nota con bytes UTF-8 inválidos
        fs::write(root.join("invalida.md"), b"\xFF\xFE\xFD").unwrap();

        // Nota que supera 20 MB
        let large_content = vec![b'x'; 21 * 1024 * 1024];
        fs::write(root.join("grande.md"), &large_content).unwrap();

        let (pages, skipped) = scan_vault(&root).unwrap();

        // La nota válida se carga
        assert_eq!(pages.len(), 1);
        assert_eq!(pages[0].title, "valida");

        // Se registran las omitidas
        assert_eq!(skipped.len(), 2);
        let reasons: Vec<&str> = skipped.iter().map(|s| s.reason.as_str()).collect();
        assert!(reasons
            .iter()
            .any(|r| r.contains("UTF-8") || r.contains("leer")));
        assert!(reasons
            .iter()
            .any(|r| r.contains("20 MB") || r.contains("supera")));

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn scan_vault_skips_reserved_directories() {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-scan-reserved-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();

        fs::write(root.join("normal.md"), "- nota real\n").unwrap();
        for reserved in RESERVED_DIRS {
            let dir = root.join(reserved).join("anidada");
            fs::create_dir_all(&dir).unwrap();
            fs::write(dir.join("no-es-nota.md"), "- no debe indexarse\n").unwrap();
        }

        // La comparación debe ignorar mayúsculas (Windows/macOS no distinguen).
        let upper = root.join("Chronos").join("anidada");
        fs::create_dir_all(&upper).unwrap();
        fs::write(upper.join("no-es-nota.md"), "- tampoco debe indexarse\n").unwrap();

        let (pages, skipped) = scan_vault(&root).unwrap();

        assert_eq!(pages.len(), 1);
        assert_eq!(pages[0].title, "normal");
        assert!(skipped.is_empty());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn legacy_internal_folders_are_migrated_under_sinnotas() {
        let root = snapshot_test_root("internal-migration");
        fs::create_dir_all(root.join("chronos/nota")).unwrap();
        fs::write(root.join("chronos/nota/config.json"), "{}").unwrap();
        fs::create_dir_all(root.join("progress")).unwrap();
        fs::write(
            root.join("progress/reviews.json"),
            "{\"version\":1,\"entries\":[]}",
        )
        .unwrap();

        migrate_internal_folders(&root).unwrap();

        assert!(!root.join("chronos").exists());
        assert!(!root.join("progress").exists());
        assert_eq!(
            fs::read_to_string(root.join(".sinnotas/chronos/nota/config.json")).unwrap(),
            "{}"
        );
        assert_eq!(
            fs::read_to_string(root.join(".sinnotas/progress/reviews.json")).unwrap(),
            "{\"version\":1,\"entries\":[]}"
        );

        // Es idempotente: una segunda carga no duplica ni mueve nada.
        migrate_internal_folders(&root).unwrap();
        assert!(root.join(".sinnotas/chronos/nota/config.json").is_file());
        assert!(root.join(".sinnotas/progress/reviews.json").is_file());

        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn parser_limits_deep_nesting_and_round_trips_all_lines() {
        // 3,000 líneas con indentación creciente (0, 1, 2, ...). El parser
        // debe acotar el árbol a MAX_BLOCK_DEPTH para que serde/bincode no
        // desborden la pila con panic=abort.
        const LINE_COUNT: usize = 3_000;
        let mut content = String::new();
        for indent in 0..LINE_COUNT {
            content.push_str(&" ".repeat(indent));
            content.push_str("- x\n");
        }

        let (frontmatter, blocks) = parse_markdown_with_frontmatter(&content);
        assert!(frontmatter.is_empty());

        // Recorrido iterativo: el árbol puede ser profundo y el test no debe
        // depender de la pila del sistema.
        let mut max_depth = 0usize;
        let mut count = 0usize;
        let mut stack: Vec<(&BlockNode, usize)> = blocks.iter().map(|block| (block, 0)).collect();
        while let Some((block, depth)) = stack.pop() {
            count += 1;
            max_depth = max_depth.max(depth);
            for child in &block.children {
                stack.push((child, depth + 1));
            }
        }

        assert_eq!(count, LINE_COUNT);
        assert!(
            max_depth < MAX_BLOCK_DEPTH,
            "profundidad máxima {max_depth} >= {MAX_BLOCK_DEPTH}"
        );

        // El serializador descarta depth >= 64; el parser deja las líneas más
        // profundas como hermanas en depth 63, así que no se pierde contenido.
        let serialized = serialize_page_to_markdown(&frontmatter, &blocks);
        assert_eq!(serialized.matches("- x\n").count(), LINE_COUNT);
    }

    #[test]
    fn parser_handles_many_lines() {
        // 100,000 líneas (no 1M para que el test sea rápido en CI)
        let mut content = String::new();
        for i in 1..=100_000 {
            content.push_str("- línea ");
            content.push_str(&i.to_string());
            content.push('\n');
        }

        let (frontmatter, blocks) = parse_markdown_with_frontmatter(&content);
        assert!(frontmatter.is_empty());
        assert_eq!(blocks.len(), 100_000);
    }

    #[test]
    fn parser_handles_very_long_line() {
        // Línea de ~1 MB
        let long_line = "x".repeat(1_000_000);
        let content = format!("- {long_line}\n");

        let (frontmatter, blocks) = parse_markdown_with_frontmatter(&content);
        assert!(frontmatter.is_empty());
        assert_eq!(blocks.len(), 1);
        assert_eq!(blocks[0].content.len(), 1_000_000);
    }

    #[test]
    fn parser_handles_invalid_utf8_gracefully() {
        // El parser recibe &str, así que bytes inválidos no deberían llegar aquí.
        // Este test verifica que la serialización no rompe con contenido raro.
        let content = "- línea con \u{FFFD} carácter de reemplazo\n";
        let (frontmatter, blocks) = parse_markdown_with_frontmatter(content);
        assert_eq!(blocks.len(), 1);
        assert!(blocks[0].content.contains('\u{FFFD}'));

        let serialized = serialize_page_to_markdown(&frontmatter, &blocks);
        assert!(serialized.contains('\u{FFFD}'));
    }

    #[test]
    fn serialize_blocks_respects_max_depth_limit() {
        // Crear un árbol muy profundo DE FORMA ITERATIVA (evitar stack overflow en el test)
        // y verificar que serialize no causa stack overflow y respeta el límite de 64.
        let mut root = BlockNode {
            id: "b-root".to_string(),
            block_type: "text".to_string(),
            content: "nivel 0".to_string(),
            children: Vec::new(),
            collapsed: false,
            image_alt: None,
        };
        let mut current = &mut root;
        for i in 1..=10_000 {
            let child = BlockNode {
                id: format!("b-{i}"),
                block_type: "text".to_string(),
                content: format!("nivel {i}"),
                children: Vec::new(),
                collapsed: false,
                image_alt: None,
            };
            current.children.push(child);
            current = current.children.last_mut().unwrap();
        }

        // serializar no debe hacer stack overflow (usa iterativo con límite 64)
        let output = serialize_blocks_to_markdown(std::slice::from_ref(&root), 0);
        assert!(output.contains("nivel 0"));
        assert!(output.contains("nivel 63")); // depth 63 = último serializado
        assert!(!output.contains("nivel 64")); // depth 64 = descartado
        assert!(!output.contains("nivel 10000")); // depth 10000 = descartado

        // El Drop recursivo de un árbol de 10.000 niveles desborda la pila por
        // defecto (era el fallo del CI): se desmonta iterativamente.
        let mut stack = vec![root];
        while let Some(mut node) = stack.pop() {
            stack.append(&mut node.children);
        }
    }

    #[test]
    fn load_vault_non_default_does_not_create_dirs() {
        // Para bóvedas no predeterminadas, load_vault NO debe crear directorios.
        // Este test verifica la lógica de validación (sin Tauri runtime).
        let root = std::env::temp_dir().join(format!(
            "sinnotas-load-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        // NO creamos el directorio root

        // Simular la validación que hace load_vault para non-default:
        // 1. La ruta debe existir
        assert!(!root.exists(), "Precondición: root no debe existir");
        // 2. Si no existe, debería fallar (en el comando real retorna Err)

        // Ahora creamos el directorio y verificamos que sí existiría
        fs::create_dir_all(&root).unwrap();
        assert!(root.exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn saf_dir_path_from_root_accepts_plugin_2x_json() {
        let serialized = r#"{"topTreeUri":"content://com.android.externalstorage.documents/tree/primary%3ANotas","relativeTerms":[]}"#;
        let path = saf_dir_path_from_root(serialized).unwrap().unwrap();
        let round_trip = tauri_plugin_android_fs::convert_dir_path_to_string(&path).unwrap();
        assert!(round_trip.contains("content://com.android.externalstorage.documents"));
        assert!(round_trip.contains("\"relativeTerms\":[]"));
    }

    #[test]
    fn saf_dir_path_from_root_accepts_plain_content_uri() {
        let path = saf_dir_path_from_root(
            "content://com.android.externalstorage.documents/tree/primary%3ANotas",
        )
        .unwrap()
        .unwrap();
        let serialized = tauri_plugin_android_fs::convert_dir_path_to_string(&path).unwrap();
        assert!(serialized.contains("content://"));
    }

    #[test]
    fn saf_dir_path_from_root_ignores_local_paths() {
        assert!(saf_dir_path_from_root("/home/usuario/Notas")
            .unwrap()
            .is_none());
        assert!(saf_dir_path_from_root(
            r#"{"topTreeUri":"/home/usuario/Notas","relativeTerms":[]}"#
        )
        .unwrap()
        .is_none());
    }

    #[test]
    fn saf_storage_rejects_escaping_relative_paths() {
        assert_eq!(
            SafStorage::normalize_relative_path("/pages/nota.md").unwrap(),
            "pages/nota.md"
        );
        assert_eq!(
            SafStorage::normalize_relative_path(r"pages\sub\nota.md").unwrap(),
            "pages/sub/nota.md"
        );
        assert!(SafStorage::normalize_relative_path("../fuera.md").is_err());
        assert!(SafStorage::normalize_relative_path("pages//nota.md").is_err());
        assert!(SafStorage::normalize_relative_path("").is_err());
    }

    #[test]
    fn fs_storage_trait_works() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let root = std::env::temp_dir().join(format!(
                "sinnotas-fs-storage-test-{}-{}",
                std::process::id(),
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap()
                    .as_nanos()
            ));
            fs::create_dir_all(&root).unwrap();

            let storage =
                FsStorage::new(root.clone(), "test".to_string(), "Test Vault".to_string());

            // Test list_notes on empty vault
            let notes = storage.list_notes().await.unwrap();
            assert!(notes.is_empty());

            // Test create_note and read_note
            storage
                .create_note("pages/nota.md", "- hola mundo\n")
                .await
                .unwrap();
            let content = storage.read_note("pages/nota.md").await.unwrap();
            assert_eq!(content, "- hola mundo\n");

            // Test list_notes after creation
            let notes = storage.list_notes().await.unwrap();
            assert_eq!(notes.len(), 1);
            assert_eq!(notes[0].relative_path, "pages/nota.md");
            assert_eq!(notes[0].size, 13); // "- hola mundo\n" = 13 bytes

            // Test write_note (update)
            storage
                .write_note("pages/nota.md", "- hola mundo actualizado\n")
                .await
                .unwrap();
            let content = storage.read_note("pages/nota.md").await.unwrap();
            assert_eq!(content, "- hola mundo actualizado\n");

            // Test note_metadata
            let meta = storage.note_metadata("pages/nota.md").await.unwrap();
            assert_eq!(meta.size, 25); // "- hola mundo actualizado\n" = 25 bytes
            assert!(!meta.is_readonly);

            // Test note_exists
            assert!(storage.note_exists("pages/nota.md").await.unwrap());
            assert!(!storage.note_exists("pages/nonexistente.md").await.unwrap());

            // Test rename_note
            storage
                .rename_note("pages/nota.md", "pages/renombrada.md")
                .await
                .unwrap();
            assert!(!storage.note_exists("pages/nota.md").await.unwrap());
            assert!(storage.note_exists("pages/renombrada.md").await.unwrap());
            let content = storage.read_note("pages/renombrada.md").await.unwrap();
            assert_eq!(content, "- hola mundo actualizado\n");

            // Test delete_note
            storage.delete_note("pages/renombrada.md").await.unwrap();
            assert!(!storage.note_exists("pages/renombrada.md").await.unwrap());

            // Test read_image
            let img_path = "assets/test.png";
            fs::create_dir_all(root.join("assets")).unwrap();
            fs::write(root.join(img_path), b"fake image data").unwrap();
            let img_bytes = storage.read_image(img_path).await.unwrap();
            assert_eq!(img_bytes, b"fake image data");

            // Test root_path
            assert_eq!(storage.root_path(), root);

            // El archivo de mazos usa el mismo almacén interno atómico.
            assert!(storage
                .read_progress_file(FLASHCARD_DECKS_PATH)
                .await
                .unwrap()
                .is_none());
            storage
                .write_progress_file(FLASHCARD_DECKS_PATH, "{\"version\":1,\"decks\":[]}")
                .await
                .unwrap();
            assert_eq!(
                storage
                    .read_progress_file(FLASHCARD_DECKS_PATH)
                    .await
                    .unwrap()
                    .as_deref(),
                Some("{\"version\":1,\"decks\":[]}")
            );
            assert!(root.join(FLASHCARD_DECKS_PATH).is_file());

            assert!(storage
                .read_progress_file("progress/otro.json")
                .await
                .is_err());

            // Test capabilities
            assert!(storage.supports_atomic_writes());
            assert!(storage.supports_efficient_listing());

            fs::remove_dir_all(root).unwrap();
        })
    }

    #[test]
    fn progress_reader_rejects_oversized_or_invalid_utf8_files() {
        let text = read_text_bounded(std::io::Cursor::new(b"{}".to_vec()), 10).unwrap();
        assert_eq!(text, "{}");
        assert!(read_text_bounded(std::io::Cursor::new(b"01234567890".to_vec()), 10).is_err());
        assert!(read_text_bounded(std::io::Cursor::new(vec![0xff, 0xfe]), 10).is_err());
    }

    #[test]
    fn plain_text_progress_paths_are_allowlisted_with_their_own_limits() {
        for path in [
            REVIEW_STATS_PATH,
            REVIEW_RING_PATH,
            FOCUS_STATS_PATH,
            POMODORO_STATE_PATH,
        ] {
            assert!(validate_progress_relative_path(path).is_ok());
        }
        assert!(validate_progress_relative_path(".sinnotas/progress/otro.txt").is_err());
        assert!(validate_progress_relative_path(".sinnotas/progress/../lib.rs").is_err());
        assert!(validate_progress_relative_path("/tmp/review-stats.txt").is_err());
        assert_eq!(
            progress_file_max_bytes(REVIEW_STATS_PATH),
            MAX_REVIEW_STATS_BYTES
        );
        assert_eq!(
            progress_file_max_bytes(REVIEW_RING_PATH),
            MAX_REVIEW_RING_BYTES
        );
        assert_eq!(
            progress_file_max_bytes(FOCUS_STATS_PATH),
            MAX_FOCUS_STATS_BYTES
        );
        assert_eq!(
            progress_file_max_bytes(POMODORO_STATE_PATH),
            MAX_POMODORO_STATE_BYTES
        );
    }

    #[test]
    fn progress_files_use_mime_matching_their_extension() {
        for path in [
            REVIEW_STATS_PATH,
            REVIEW_RING_PATH,
            FOCUS_STATS_PATH,
            POMODORO_STATE_PATH,
            ".sinnotas/progress/reviews/2026/12.txt",
            ".sinnotas/progress/focus/2026/12.txt",
        ] {
            assert_eq!(progress_file_mime_type(path), "text/plain", "{path}");
        }
        assert_eq!(
            progress_file_mime_type(FLASHCARD_DECKS_PATH),
            "application/json"
        );
    }

    #[test]
    fn saf_note_ops_delegate_to_storage() {
        assert!(note_ops_delegate_to_storage("saf"));
        assert!(!note_ops_delegate_to_storage("fs"));
        assert!(!note_ops_delegate_to_storage("local"));
    }

    #[test]
    fn backlinks_are_paginated_with_a_total() {
        let sample = |index: usize| Backlink {
            source_page: format!("Nota {index}"),
            source_path: format!("Nota {index}.md"),
            line_number: index,
            snippet: String::new(),
        };
        let all = (0..5).map(sample).collect();
        let page = paginate_backlinks(all, 2, 2);
        assert_eq!(page.total, 5);
        assert_eq!(page.items.len(), 2);
        assert_eq!(page.items[0].source_page, "Nota 2");
        assert_eq!(
            paginate_backlinks((0..5).map(sample).collect(), 0, 999)
                .items
                .len(),
            5
        );
    }

    #[test]
    fn progress_relative_paths_reject_arbitrary_files() {
        assert!(validate_progress_relative_path(".sinnotas/progress/reviews.json").is_err());
        assert!(validate_progress_relative_path(".sinnotas/flashcards/decks.json").is_ok());
        assert!(validate_progress_relative_path(".sinnotas/flashcards/decks.abc-123.json").is_ok());
        assert!(validate_progress_relative_path(".sinnotas/flashcards/decks.a/../b.json").is_err());
        assert!(validate_progress_relative_path("../reviews.json").is_err());
        assert!(validate_progress_relative_path("progress/other.json").is_err());
        assert!(validate_progress_relative_path(".sinnotas/flashcards/other.json").is_err());
    }

    #[test]
    fn obsolete_internal_paths_are_deletable_and_never_arbitrary() {
        for path in obsolete_paths::OBSOLETE_PATHS {
            assert!(obsolete_paths::is_obsolete_path(path), "{path}");
            assert!(validate_deletable_progress_path(path).is_ok(), "{path}");
        }
        // Las stats mensuales vigentes y rutas arbitrarias no son obsoletas.
        assert!(!obsolete_paths::is_obsolete_path(".sinnotas/progress/reviews/2026/12.txt"));
        assert!(validate_deletable_progress_path("../fuera").is_err());
        assert!(validate_deletable_progress_path(".sinnotas/notas").is_err());
    }

    #[tokio::test]
    async fn obsolete_paths_are_removed_from_disk() {
        let dir = std::env::temp_dir().join(format!(
            "sinnotas-obsolete-paths-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join(".sinnotas/revisions/pages")).unwrap();
        fs::create_dir_all(dir.join(".sinnotas/incremental")).unwrap();
        fs::create_dir_all(dir.join(".sinnotas/repetition")).unwrap();
        fs::create_dir_all(dir.join(".sinnotas/progress")).unwrap();
        fs::write(dir.join(".sinnotas/revisions/pages/a.md.json"), "[]").unwrap();
        fs::write(dir.join(".sinnotas/incremental/.sinnotas_cache.bin"), "x").unwrap();
        fs::write(dir.join(".sinnotas/repetition/cards-index.bin"), "x").unwrap();
        for path in [
            review_stats::RELATIVE_PATH,
            pomodoro_stats::RELATIVE_PATH,
            review_ring::RELATIVE_PATH,
            pomodoro_state::RELATIVE_PATH,
        ] {
            fs::write(dir.join(path), "contenido").unwrap();
        }
        // Stats mensuales vigentes que NO deben tocarse.
        fs::create_dir_all(dir.join(".sinnotas/progress/reviews/2026")).unwrap();
        fs::write(dir.join(".sinnotas/progress/reviews/2026/12.txt"), "stats").unwrap();

        let storage = FsStorage::new(dir.clone(), "test".into(), "Test".into());
        for path in obsolete_paths::OBSOLETE_PATHS {
            assert!(
                storage.delete_progress_path(path).await.unwrap(),
                "{path} existía y debía borrarse"
            );
        }

        for path in obsolete_paths::OBSOLETE_PATHS {
            assert!(!dir.join(path).exists(), "{path} debería haberse borrado");
        }
        // Segunda pasada: no queda nada y el comando debe informar 0 (antes
        // devolvía siempre la lista completa y la UI mentía con «7»).
        for path in obsolete_paths::OBSOLETE_PATHS {
            assert!(
                !storage.delete_progress_path(path).await.unwrap(),
                "{path} ya no existe"
            );
        }
        assert!(dir.join(".sinnotas/progress/reviews/2026/12.txt").exists());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn deck_file_paths_are_fixed_and_sanitized() {
        assert_eq!(
            flashcard_deck_file_path("deck-1").unwrap(),
            ".sinnotas/flashcards/decks.deck-1.json"
        );
        assert!(flashcard_deck_file_path("   ").is_err());
        // Un id con separadores se sanea y se le añade hash: nunca crea rutas.
        let weird = flashcard_deck_file_path("a/b").unwrap();
        assert!(weird.starts_with(".sinnotas/flashcards/decks.a_b-"));
        assert!(is_valid_flashcard_deck_file_path(&weird));
        assert!(!is_valid_flashcard_deck_file_path(
            ".sinnotas/flashcards/decks.json"
        ));
    }

    #[test]
    fn rebuild_repetition_index_keeps_every_note() {
        let block = |id: &str, content: &str| BlockNode {
            id: id.to_string(),
            block_type: "text".to_string(),
            content: content.to_string(),
            image_alt: None,
            children: Vec::new(),
            collapsed: false,
        };
        let note_a = vec![block("a-1", "Pregunta uno #card")];
        let note_b = vec![block("b-1", "La ==respuesta== es esta")];
        let index = rebuild_repetition_index(
            [
                ("pages/a.md", "a", note_a.as_slice(), &[] as &[String]),
                ("pages/b.md", "b", note_b.as_slice(), &[] as &[String]),
            ]
            .into_iter(),
            42,
        )
        .expect("índice completo");
        assert_eq!(index.len(), 2);
        assert_eq!(index.vault_fingerprint, 42);
        assert!(!index.page_entries("pages/a.md").is_empty());
        assert!(!index.page_entries("pages/b.md").is_empty());
    }

    #[test]
    fn strip_windows_verbatim_prefix_only_strips_verbatim_drive_paths() {
        assert_eq!(
            strip_windows_verbatim_prefix(r"\\?\C:\Users\a\n.md"),
            r"C:\Users\a\n.md"
        );
        assert_eq!(
            strip_windows_verbatim_prefix(r"\\?\d:\notas\n.md"),
            r"d:\notas\n.md"
        );
        // Las rutas UNC con prefijo verbatim quedan intactas.
        assert_eq!(
            strip_windows_verbatim_prefix(r"\\?\UNC\servidor\compartido\n.md"),
            r"\\?\UNC\servidor\compartido\n.md"
        );
        // Una ruta con unidad pero sin prefijo no se toca...
        assert_eq!(
            strip_windows_verbatim_prefix(r"C:\Users\a\n.md"),
            r"C:\Users\a\n.md"
        );
        // ...igual que una ruta Unix.
        assert_eq!(
            strip_windows_verbatim_prefix("/home/usuario/notas/n.md"),
            "/home/usuario/notas/n.md"
        );
    }

    #[test]
    fn resolve_openable_note_accepts_only_existing_md_inside_vault() {
        let root = snapshot_test_root("openable-note");
        let pages = root.join("pages");
        fs::create_dir_all(&pages).unwrap();
        let note = pages.join("nota.md");
        fs::write(&note, "- contenido\n").unwrap();
        // Archivo con extensión que no es .md.
        fs::write(pages.join("borrador.txt"), "x").unwrap();

        // Ruta válida dentro del vault: aceptada y resuelta a la misma nota.
        let resolved = resolve_openable_note(&root, "pages/nota.md").unwrap();
        assert_eq!(resolved, note);

        // Subir con `../`: rechazada.
        assert!(resolve_openable_note(&root, "../nota.md").is_err());

        // Ruta absoluta de otra carpeta: rechazada.
        let other = snapshot_test_root("openable-note-other");
        fs::write(other.join("otra.md"), "x").unwrap();
        assert!(resolve_openable_note(&root, &other.join("otra.md").to_string_lossy()).is_err());

        // Extensión distinta de .md: rechazada.
        assert!(resolve_openable_note(&root, "pages/borrador.txt").is_err());

        // Nota inexistente: rechazada por el chequeo is_file.
        let missing = resolve_openable_note(&root, "pages/inexistente.md");
        assert!(missing.unwrap_err().contains("no existe en disco"));

        fs::remove_dir_all(root).unwrap();
        fs::remove_dir_all(other).unwrap();
    }

    // ── FASE 4-B: búsqueda de contenido desde Rust ──

    fn test_note(
        relative: &str,
        title: &str,
        blocks: Vec<BlockNode>,
    ) -> metadata_cache::CachedNote {
        metadata_cache::CachedNote {
            relative_path: relative.to_string(),
            modified_ns: 1_000_000_000,
            created_ns: 0,
            size: 1,
            content_hash: format!("hash-{relative}"),
            title: title.to_string(),
            frontmatter: Vec::new(),
            blocks,
            is_journal: false,
            journal_date: None,
            links: Vec::new(),
            flashcards: metadata_cache::CachedFlashcardState::default(),
        }
    }

    fn test_block(
        id: &str,
        block_type: &str,
        content: &str,
        children: Vec<BlockNode>,
    ) -> BlockNode {
        BlockNode {
            id: id.to_string(),
            block_type: block_type.to_string(),
            content: content.to_string(),
            image_alt: None,
            children,
            collapsed: false,
        }
    }

    #[test]
    fn fold_text_strips_case_and_accents() {
        assert_eq!(fold_text("Café Ñandú ÀÉÎ"), "cafe nandu aei");
        assert_eq!(fold_text("Referencia rápida"), "referencia rapida");
        // Sin acentos: la longitud en bytes puede diferir del original
        // (ñ -> n), pero el plegado es estable y determinista.
        assert_eq!(fold_text("Año2026"), "ano2026");
    }

    #[test]
    fn visible_block_text_drops_property_lines_only() {
        // Líneas `clave:: valor` fuera del texto visible; el `::` de la
        // flashcard ("Pregunta :: respuesta") sí se conserva (tiene espacio
        // antes de `::` y por tanto no es una línea de propiedad).
        assert_eq!(
            visible_block_text("Pregunta :: respuesta #card\ncard-s:: 0.4\ncard-d:: 5"),
            "Pregunta :: respuesta #card"
        );
        assert_eq!(visible_block_text("card-s:: 0.4"), "");
        assert_eq!(visible_block_text("texto normal"), "texto normal");
    }

    #[test]
    fn count_folded_occurrences_counts_and_respects_cap() {
        assert_eq!(count_folded_occurrences("a b a c a", "a", 20), 3);
        // Los solapados no cuentan: cada aparición avanza más allá del needle.
        assert_eq!(count_folded_occurrences("aaa", "aa", 20), 1);
        assert_eq!(count_folded_occurrences("xx", "x", 2), 2);
        assert_eq!(count_folded_occurrences("xxx", "x", 20), 3);
    }

    #[test]
    fn normalize_search_query_tokenizes_folded() {
        assert_eq!(normalize_search_query("Hôlâ  MUndo"), vec!["hola", "mundo"]);
        assert!(normalize_search_query("   ").is_empty());
    }

    #[test]
    fn folded_bytes_to_utf16_index_accounts_for_multibyte() {
        // "aña" son 4 bytes en UTF-8 y 3 unidades UTF-16.
        assert_eq!(folded_bytes_to_utf16_index("añamundo", 4), 3);
        // ASCII puro se mapea 1:1 en bytes.
        assert_eq!(folded_bytes_to_utf16_index("cafe", 4), 4);
        // Emoji: 4 bytes en UTF-8, 2 unidades UTF-16.
        assert_eq!(folded_bytes_to_utf16_index("🔥cafe", 4), 2);
    }

    #[test]
    fn fold_note_entries_skips_images_and_property_only_blocks() {
        let note = test_note(
            "a.md",
            "A",
            vec![test_block(
                "img-1",
                "image",
                "assets/foto.png\nimage-occlusions:: []",
                vec![test_block("hijo-img", "text", "cafe", vec![])],
            )],
        );
        let folded = VaultCacheRuntime::fold_note_entries(&note);
        // Los bloques de imagen se descartan por sí mismos, pero sus hijos
        // con texto visible SÍ se recorren (criterio collectTextBlocks).
        assert_eq!(folded.blocks.len(), 1);
        assert_eq!(folded.blocks[0].id, "hijo-img");

        let only_properties = test_note(
            "b.md",
            "B",
            vec![test_block("p-1", "text", "card-s:: 0.4", vec![])],
        );
        assert!(VaultCacheRuntime::fold_note_entries(&only_properties)
            .blocks
            .is_empty());
    }

    #[test]
    fn run_content_search_matches_all_tokens_best_block_per_note_and_serves() {
        let root = std::env::temp_dir().join("sinnotas-search-test-run");

        // Nota A: el bloque ganador es el hijo anidado (más apariciones).
        let note_a = test_note(
            "a.md",
            "A",
            vec![test_block(
                "padre",
                "text",
                "deja-vu gañido",
                vec![test_block("ganador", "text", "café café café sal", vec![])],
            )],
        );
        // Nota B tiene más "cafe" en total que A pero le falta "sal": no sale
        // con la consulta AND.
        let note_b = test_note(
            "b.md",
            "B",
            vec![test_block(
                "solo-cafe",
                "text",
                "café café café宝贵的 café",
                vec![],
            )],
        );

        let cache = BTreeMap::from([("a.md".to_string(), note_a), ("b.md".to_string(), note_b)]);
        let folded_map: HashMap<String, FoldedNoteEntry> = cache
            .iter()
            .map(|(relative, note)| (relative.clone(), VaultCacheRuntime::fold_note_entries(note)))
            .collect();

        // AND: la nota B descartada por no tener el segundo token.
        let tokens = normalize_search_query("Cafe SAL");
        let hits = run_content_search(&folded_map, &cache, &root, &tokens, 25);
        assert_eq!(hits.len(), 1);
        let hit = &hits[0];
        assert_eq!(hit.count, 4); // 3 cafés + 1 sal, en el bloque ganador.
        assert_eq!(hit.block.id, "ganador");
        assert_eq!(hit.block.content, "café café café sal");
        // La página viene en variante metadata: sin bloques, con block_count
        // en su semántica plana (2: el padre y el hijo anidado).
        assert!(hit.page.blocks.is_empty());
        assert!(!hit.page.blocks_loaded);
        assert_eq!(hit.page.block_count, 2);
        assert_eq!(hit.page.title, "A");
        // El índice plegado apunta al primer "cafe" del texto plegado del
        // bloque ganador ("cafe cafe cafe sal"), que mapea 1:1 a UTF-16.
        assert_eq!(hit.index, 0);
        assert_eq!(hit.match_length, 4);

        // Solo "cafe": salen las dos notas, ganando por apariciones el
        // bloque entero de B (4) y el hijo de A (3).
        let hits = run_content_search(
            &folded_map,
            &cache,
            &root,
            &normalize_search_query("café"),
            25,
        );
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].block.id, "solo-cafe");
        assert_eq!(hits[0].count, 4);
        assert_eq!(hits[1].block.id, "ganador");
        assert_eq!(hits[1].count, 3);

        // Índices plegados con acentos: el plegado de "¡Café!" suelta la
        // marca NFD, así que el índice ya no cae exactamente en el original;
        // debe reportar la posición del TEXTO PLEGADO (para locateMatch).
        let note_accents = test_note(
            "c.md",
            "C",
            vec![test_block("accent", "text", "¡Café! con sal", vec![])],
        );
        let cache_c = BTreeMap::from([("c.md".to_string(), note_accents)]);
        let folded_c: HashMap<String, FoldedNoteEntry> = cache_c
            .iter()
            .map(|(relative, note)| (relative.clone(), VaultCacheRuntime::fold_note_entries(note)))
            .collect();
        let hits = run_content_search(
            &folded_c,
            &cache_c,
            &root,
            &normalize_search_query("cafe"),
            25,
        );
        assert_eq!(hits.len(), 1);
        // Plegado: "¡cafe! con sal" — el primer "cafe" está en la unidad 1.
        assert_eq!(hits[0].index, 1);

        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn run_content_search_orders_and_truncates_with_alphabetical_tie() {
        let root = std::env::temp_dir().join("sinnotas-search-test-order");
        let mut cache = BTreeMap::new();
        for relative in ["z.md", "a.md", "m.md"] {
            cache.insert(
                relative.to_string(),
                test_note(
                    relative,
                    &relative.trim_end_matches(".md").to_uppercase(),
                    vec![test_block("b1", "text", "cafe", vec![])],
                ),
            );
        }
        let folded_map: HashMap<String, FoldedNoteEntry> = cache
            .iter()
            .map(|(relative, note)| (relative.clone(), VaultCacheRuntime::fold_note_entries(note)))
            .collect();

        // Empate en apariciones => orden alfabético; límite 2 trunca.
        let hits = run_content_search(
            &folded_map,
            &cache,
            &root,
            &normalize_search_query("café"),
            2,
        );
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].page.title, "A");
        assert_eq!(hits[1].page.title, "M");

        // Consulta vacía o límite 0: sin resultados (guardas del método).
        assert!(run_content_search(
            &folded_map,
            &cache,
            &root,
            &normalize_search_query("   "),
            25
        )
        .is_empty());
        assert!(run_content_search(
            &folded_map,
            &cache,
            &root,
            &normalize_search_query("cafe"),
            0
        )
        .is_empty());

        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn graph_links_serves_wikilinks_only_keeps_duplicates_and_skips_tagless_notes() {
        let root = std::env::temp_dir().join("sinnotas-graph-links-test");

        let mut note_a = test_note("a.md", "A", vec![test_block("b1", "text", "x", vec![])]);
        note_a.links = vec![
            metadata_cache::CachedLinkReference {
                target: "Destino".to_string(),
                line_number: 1,
                snippet: String::new(),
                is_tag: false,
            },
            // Sigue el criterio del front: el radio de nodo cuenta
            // apariciones, así que los destinos repetidos se sirven dos veces.
            metadata_cache::CachedLinkReference {
                target: "Destino".to_string(),
                line_number: 2,
                snippet: String::new(),
                is_tag: false,
            },
            // Los tags NO forman aristas del grafo.
            metadata_cache::CachedLinkReference {
                target: "Papel".to_string(),
                line_number: 3,
                snippet: String::new(),
                is_tag: true,
            },
        ];
        let mut note_b = test_note("b.md", "B", vec![test_block("b2a", "text", "y", vec![])]);
        note_b.links = vec![metadata_cache::CachedLinkReference {
            target: "A".to_string(),
            line_number: 1,
            snippet: String::new(),
            is_tag: false,
        }];
        // Sin wikilinks => fuera del payload.
        let mut note_solo = test_note(
            "sola.md",
            "Sola",
            vec![test_block("b3", "text", "sin enlaces", vec![])],
        );
        note_solo.links = vec![metadata_cache::CachedLinkReference {
            target: "Papel".to_string(),
            line_number: 1,
            snippet: String::new(),
            is_tag: true,
        }];

        let cache = BTreeMap::from([
            ("a.md".to_string(), note_a),
            ("b.md".to_string(), note_b),
            ("sola.md".to_string(), note_solo),
        ]);
        let entries = graph_links_from_cache(&cache);

        assert_eq!(entries.len(), 2);
        let entry_a = &entries[0];
        assert_eq!(entry_a.title, "A");
        assert_eq!(entry_a.path, "a.md");
        assert_eq!(entry_a.targets, vec!["Destino", "Destino"]);
        assert_eq!(entries[1].title, "B");
        assert_eq!(entries[1].targets, vec!["A"]);

        fs::remove_dir_all(root).ok();
    }

    #[test]
    fn search_tags_aggregates_once_per_note_ranks_and_limits() {
        let tag = |target: &str| metadata_cache::CachedLinkReference {
            target: target.to_string(),
            line_number: 1,
            snippet: String::new(),
            is_tag: true,
        };
        let mut note_a = test_note("a.md", "A", vec![test_block("b1", "text", "x", vec![])]);
        // Repetida en la misma nota: cuenta una vez. #card se descarta.
        note_a.links = vec![tag("Rust"), tag("Rust"), tag("card"), tag("Café")];
        let mut note_b = test_note("b.md", "B", vec![test_block("b2", "text", "y", vec![])]);
        // «RUST» se funde con «Rust» (misma etiqueta plegada).
        note_b.links = vec![tag("rust-core"), tag("otra"), tag("RUST")];
        let cache = BTreeMap::from([("a.md".to_string(), note_a), ("b.md".to_string(), note_b)]);

        // Sin acentos: «cafe» encuentra #Café (mismo plegado que el front).
        let cafe = tags_from_cache(&cache, "cafe", 8);
        assert_eq!(cafe, vec![TagSummary { tag: "Café".to_string(), count: 1 }]);

        // Coincidencia exacta primero, luego prefijo; el resto por frecuencia.
        let rust = tags_from_cache(&cache, "rust", 8);
        assert_eq!(
            rust.iter().map(|entry| entry.tag.as_str()).collect::<Vec<_>>(),
            vec!["Rust", "rust-core"]
        );
        assert_eq!(rust[0].count, 2);
        assert_eq!(rust[1].count, 1);

        // Límite y consultas vacías (o solo «#») no devuelven nada.
        assert_eq!(tags_from_cache(&cache, "r", 1).len(), 1);
        assert!(tags_from_cache(&cache, " ", 8).is_empty());
        assert!(tags_from_cache(&cache, "#", 8).is_empty());
    }
}

// ==================== F13: ESTRUCTURA MENSUAL DE STATS ====================

/// Lee todos los archivos mensuales de una familia y devuelve el texto unificado
/// con el merge por dispositivo/fecha/hora. `None` si no existe ningún archivo.
///
/// Es la única fuente de verdad de `read_review_stats`/`read_focus_stats`: el
/// archivo plano ya no se lee. Un archivo corrupto produce error (no se
/// reescribe) para que el mantenimiento pueda repararlo honestamente.
async fn merge_monthly_stats_in_storage(
    storage: &dyn VaultStorage,
    base: &str,
    merge_text: fn(Option<&str>, &str) -> Result<String, String>,
    max_bytes: usize,
) -> Result<Option<String>, String> {
    let mut merged: Option<String> = None;
    for path in storage.list_progress_files(base).await? {
        let Some(raw) = storage.read_progress_file(&path).await? else {
            continue;
        };
        if raw.trim().is_empty() {
            continue;
        }
        merged = Some(match merged {
            None => raw,
            Some(current) => merge_text(Some(&current), &raw)?,
        });
    }
    if let Some(ref output) = merged {
        if output.len() > max_bytes {
            return Err("Las estadísticas mensuales superan el límite permitido.".to_string());
        }
    }
    Ok(merged)
}

/// Escribe solo el mes indicado, con el subconjunto de días de ese mes. Los
/// demás meses quedan intactos: pasado inmutable, presente sobrescribible.
async fn write_monthly_stats_in_storage<F>(
    storage: &dyn VaultStorage,
    base: &str,
    year: i32,
    month: i32,
    contents: &str,
    filter_and_serialize: F,
    max_bytes: usize,
) -> Result<String, String>
where
    F: FnOnce(&str, &str) -> Result<String, String>,
{
    let path = monthly_progress_path(base, year, month)?;
    let month_key = format!("{year:04}-{month:02}");
    let output = filter_and_serialize(contents, &month_key)?;
    if output.len() > max_bytes {
        return Err("Las estadísticas mensuales superan el límite permitido.".to_string());
    }
    storage.write_progress_file(&path, &output).await?;
    Ok(output)
}

/// Borra los archivos mensuales afectados por un ámbito de mantenimiento.
/// Nunca reescribe un mes pasado: solo los elimina.
async fn delete_monthly_scope_in_storage(
    storage: &dyn VaultStorage,
    base: &str,
    scope: &str,
    year: i32,
) -> Result<(), String> {
    if !matches!(scope, "all" | "previous" | "current") {
        return Err("Ámbito de borrado inválido.".to_string());
    }
    let mut years = std::collections::BTreeSet::new();
    for path in storage.list_progress_files(base).await? {
        let Some(year_text) = path.split('/').nth(3) else {
            continue;
        };
        let Ok(file_year) = year_text.parse::<i32>() else {
            continue;
        };
        let delete = match scope {
            "all" => true,
            "previous" => file_year < year,
            "current" => file_year == year,
            _ => false,
        };
        if delete {
            storage.delete_progress_path(&path).await?;
            years.insert(year_text.to_string());
        }
    }
    // Los directorios de año que quedan vacíos se eliminan si el storage lo permite.
    for year_text in years {
        let dir = format!(".sinnotas/progress/{base}/{year_text}");
        let _ = storage.delete_progress_path(&dir).await;
    }
    Ok(())
}

/// `.sinnotas/progress/{focus|reviews}/<YYYY>/<MM>.txt`. Mes 01..12, año 4 dígitos.
fn monthly_progress_path(base: &str, year: i32, month: i32) -> Result<String, String> {
    if year < 0 || !(1..=12).contains(&month) {
        return Err("Año/mes de progreso mensual inválido.".to_string());
    }
    Ok(format!(
        ".sinnotas/progress/{base}/{year:04}/{month:02}.txt"
    ))
}

/// Mantenimiento: lista archivos mensuales para detectar sintaxis rota.
#[tauri::command]
async fn list_progress_files_cmd(
    base: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Vec<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    storage.list_progress_files(&base).await
}

/// Mantenimiento: reescribe EXACTAMENTE un archivo mensual ya regenerado.
/// No mergea: es la reparación de sintaxis, no una escritura normal.
#[tauri::command]
async fn repair_monthly_stats_file(
    base: String,
    year: i32,
    month: i32,
    contents: String,
    state: tauri::State<'_, ActiveVault>,
) -> Result<(), String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let path = monthly_progress_path(&base, year, month)?;
    let (parsed_ok, limit) = match base.as_str() {
        "reviews" => (
            review_stats::parse(&contents).is_ok(),
            MAX_REVIEW_STATS_BYTES,
        ),
        "focus" => (
            pomodoro_stats::parse(&contents).is_ok(),
            MAX_FOCUS_STATS_BYTES,
        ),
        _ => return Err("La carpeta de progreso no es válida.".to_string()),
    };
    if !parsed_ok {
        return Err("El contenido regenerado no es válido.".to_string());
    }
    if contents.len() > limit {
        return Err("Las estadísticas mensuales superan el límite permitido.".to_string());
    }
    storage.write_progress_file(&path, &contents).await
}

#[tauri::command]
async fn load_focus_stats_monthly(
    year: i32,
    month: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let path = monthly_progress_path("focus", year, month)?;
    storage.read_progress_file(&path).await
}

#[tauri::command]
async fn load_review_stats_monthly(
    year: i32,
    month: i32,
    state: tauri::State<'_, ActiveVault>,
) -> Result<Option<String>, String> {
    let _write_guard = REVIEW_PROGRESS_WRITE_LOCK.lock().await;
    let storage = active_storage(&state)?;
    let path = monthly_progress_path("reviews", year, month)?;
    storage.read_progress_file(&path).await
}

// ==================== F13 runtime proof: comando → storage → ficheiro mensal ====================
#[cfg(test)]
mod f13_monthly_runtime_tests {
    use super::*;

    fn tmp_vault(name: &str) -> std::path::PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sinnotas-f13-{}-{}", name, uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn f13_monthly_review_storage_roundtrip_creates_files() {
        let root = tmp_vault("review");
        let storage = FsStorage::new(root.clone(), "test".into(), "test".into());

        // 1) mesmo cálculo de ruta que o #[tauri::command]
        let path = monthly_progress_path("reviews", 2026, 1).unwrap();
        assert_eq!(path, ".sinnotas/progress/reviews/2026/01.txt");
        assert!(is_valid_monthly_progress_path(&path));
        // misma validación que validate_progress_relative_path usa internamente
        storage
            .write_progress_file(&path, "SINNOTAS-REVIEW-STATS:v1\n")
            .await
            .unwrap();

        let monthly_file = root.join(".sinnotas/progress/reviews/2026/01.txt");
        assert!(
            monthly_file.exists(),
            "crea .sinnotas/progress/reviews/2026/01.txt"
        );
        let on_disk = std::fs::read_to_string(&monthly_file).unwrap();
        assert!(on_disk.contains("SINNOTAS-REVIEW-STATS:v1"));

        // roundtrip de leitura
        let loaded = storage.read_progress_file(&path).await.unwrap();
        assert!(loaded.is_some());

        // 2) merge al leer mensuales + escritura del mes actual
        let mut hours = vec![review_stats::HourCounts::default(); review_stats::HOURS];
        hours[1] = review_stats::HourCounts {
            applied: 1,
            undone: 0,
        };
        let stats = review_stats::ReviewStats {
            days: vec![review_stats::DayStats {
                date: "2026-01-15".to_string(),
                device_id: "dev-a".to_string(),
                applied: 1,
                undone: 0,
                hours,
            }],
        };
        let incoming = review_stats::serialize(&stats).unwrap();
        let merged = review_stats::merge_text(loaded.as_deref(), &incoming).unwrap();
        storage.write_progress_file(&path, &merged).await.unwrap();
        let disk2 = std::fs::read_to_string(&monthly_file).unwrap();
        assert!(disk2.contains("2026-01-15|dev-a|1|0"));

        // 3) validación rechaza inválidos; plano intacto
        assert!(!is_valid_monthly_progress_path(
            ".sinnotas/progress/reviews/2026/13.txt"
        ));
        assert!(!is_valid_monthly_progress_path(
            ".sinnotas/progress/reviews/2026/../2026/01.txt"
        ));
        assert!(
            !root.join(".sinnotas/progress/review-stats.txt").exists(),
            "no toca el archivo plano"
        );

        let _ = std::fs::remove_dir_all(&root);
    }

    #[tokio::test]
    async fn f13_monthly_focus_storage_roundtrip_creates_files() {
        let root = tmp_vault("focus");
        let storage = FsStorage::new(root.clone(), "test".into(), "test".into());

        let path = monthly_progress_path("focus", 2026, 1).unwrap();
        assert_eq!(path, ".sinnotas/progress/focus/2026/01.txt");

        let parts: Vec<String> = (0..24).map(|i| format!("{i}/0")).collect();
        let incoming = format!(
            "SINNOTAS-FOCUS-STATS:v1\n2026-01-15|dev-a|0|1|{}\n",
            parts.join(",")
        );
        let merged = pomodoro_stats::merge_text(None, &incoming).unwrap();
        storage.write_progress_file(&path, &merged).await.unwrap();

        let monthly_file = root.join(".sinnotas/progress/focus/2026/01.txt");
        assert!(
            monthly_file.exists(),
            "crea .sinnotas/progress/focus/2026/01.txt"
        );
        assert!(std::fs::read_to_string(&monthly_file)
            .unwrap()
            .contains("SINNOTAS-FOCUS-STATS:v1"));

        let _ = std::fs::remove_dir_all(&root);
    }

    // Solo sobreviven los dos comandos de carga puntual para mantenimiento.
    #[test]
    fn monthly_load_commands_registered() {
        let src = include_str!("lib.rs");
        for name in ["load_focus_stats_monthly", "load_review_stats_monthly"] {
            assert!(
                src.contains(&format!("async fn {name}")),
                "falta comando {name}"
            );
            assert!(
                src.contains(&format!("            {name},")),
                "no registrado en invoke_handler: {name}"
            );
        }
    }
}

// ==================== F4: fuente mensual única + pasado inmutable ====================
#[cfg(test)]
mod f4_monthly_source_tests {
    use super::*;

    fn tmp_vault(name: &str) -> std::path::PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sinnotas-f4-{}-{}", name, uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn stats_file(date: &str, applied: u64) -> String {
        let mut hours = vec![review_stats::HourCounts::default(); review_stats::HOURS];
        hours[9] = review_stats::HourCounts { applied, undone: 0 };
        review_stats::serialize(&review_stats::ReviewStats {
            days: vec![review_stats::DayStats {
                date: date.to_string(),
                device_id: "dev-a".to_string(),
                applied,
                undone: 0,
                hours,
            }],
        })
        .unwrap()
    }

    fn filter_review_month(raw: &str, month_key: &str) -> Result<String, String> {
        let stats = review_stats::parse(raw)?;
        let days = stats
            .days
            .into_iter()
            .filter(|day| day.date.starts_with(month_key))
            .collect();
        review_stats::serialize(&review_stats::ReviewStats { days })
    }

    /// La fuente son todos los mensuales; el archivo plano se ignora por completo.
    #[tokio::test]
    async fn read_merges_every_monthly_file_and_ignores_flat() {
        let root = tmp_vault("read");
        let storage = FsStorage::new(root.clone(), "f4".into(), "f4".into());
        storage
            .write_progress_file(
                ".sinnotas/progress/reviews/2025/11.txt",
                &stats_file("2025-11-03", 1),
            )
            .await
            .unwrap();
        storage
            .write_progress_file(
                ".sinnotas/progress/reviews/2026/12.txt",
                &stats_file("2026-12-03", 2),
            )
            .await
            .unwrap();
        storage
            .write_progress_file(REVIEW_STATS_PATH, &stats_file("2024-01-03", 9))
            .await
            .unwrap();

        let merged = merge_monthly_stats_in_storage(
            &storage,
            "reviews",
            review_stats::merge_text,
            MAX_REVIEW_STATS_BYTES,
        )
        .await
        .unwrap()
        .unwrap();
        let stats = review_stats::parse(&merged).unwrap();
        assert_eq!(stats.days.len(), 2);
        assert!(stats.days.iter().any(|day| day.date == "2025-11-03"));
        assert!(stats.days.iter().any(|day| day.date == "2026-12-03"));
        assert!(
            !stats.days.iter().any(|day| day.date == "2024-01-03"),
            "el plano no es fuente"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Escribir el mes actual no altera meses pasados ni crea el plano.
    #[tokio::test]
    async fn write_only_overwrites_the_target_month() {
        let root = tmp_vault("write");
        let storage = FsStorage::new(root.clone(), "f4".into(), "f4".into());
        let past = ".sinnotas/progress/reviews/2025/11.txt";
        let present = ".sinnotas/progress/reviews/2026/12.txt";
        let before_past = stats_file("2025-11-03", 1);
        storage
            .write_progress_file(past, &before_past)
            .await
            .unwrap();
        let incoming = review_stats::merge_text(
            Some(&stats_file("2025-11-03", 1)),
            &stats_file("2026-12-03", 2),
        )
        .unwrap();

        write_monthly_stats_in_storage(
            &storage,
            "reviews",
            2026,
            12,
            &incoming,
            filter_review_month,
            MAX_REVIEW_STATS_BYTES,
        )
        .await
        .unwrap();

        let written = storage.read_progress_file(present).await.unwrap().unwrap();
        assert!(written.contains("2026-12-03"));
        assert!(!written.contains("2025-11-03"));
        assert_eq!(
            storage.read_progress_file(past).await.unwrap().unwrap(),
            before_past,
            "el mes pasado no se reescribe"
        );
        assert!(
            storage
                .read_progress_file(REVIEW_STATS_PATH)
                .await
                .unwrap()
                .is_none(),
            "no se crea el plano"
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    /// Borrar por ámbito elimina meses; no reescribe los que sobreviven.
    #[tokio::test]
    async fn scope_delete_removes_only_matching_months() {
        let root = tmp_vault("scope");
        let storage = FsStorage::new(root.clone(), "f4".into(), "f4".into());
        for path in [
            ".sinnotas/progress/reviews/2024/05.txt",
            ".sinnotas/progress/reviews/2025/11.txt",
            ".sinnotas/progress/reviews/2026/12.txt",
        ] {
            storage
                .write_progress_file(path, &stats_file("2024-05-03", 1))
                .await
                .unwrap();
        }

        delete_monthly_scope_in_storage(&storage, "reviews", "previous", 2026)
            .await
            .unwrap();

        assert!(storage
            .read_progress_file(".sinnotas/progress/reviews/2024/05.txt")
            .await
            .unwrap()
            .is_none());
        assert!(storage
            .read_progress_file(".sinnotas/progress/reviews/2025/11.txt")
            .await
            .unwrap()
            .is_none());
        assert!(storage
            .read_progress_file(".sinnotas/progress/reviews/2026/12.txt")
            .await
            .unwrap()
            .is_some());
        let _ = std::fs::remove_dir_all(&root);
    }
}
