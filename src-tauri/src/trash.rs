//! Papelera de notas.
//!
//! Las notas borradas se copian a `app_data_dir()/trash/<huella>/` antes de
//! eliminarse del vault y se purgan a los 7 días. Vive fuera de la bóveda (en
//! datos de la app) a propósito: en Android es un filesystem real, así que no
//! hay que pelear con SAF para guardar la copia, y la restauración sí usa el
//! camino normal de escritura de notas (que ya soporta SAF).
//!
//! Cada entrada son dos archivos: `<ms>-<slug>.md` con el contenido y
//! `<ms>-<slug>.md.json` con los metadatos. Un JSON corrupto o huérfano se
//! ignora: la papelera nunca debe impedir arrancar.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub const TRASH_DIRECTORY: &str = "trash";
pub const RETENTION_MS: i64 = 7 * 24 * 60 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrashEntry {
    /// Nombre del archivo de contenido (también clave de la entrada).
    pub file: String,
    pub title: String,
    /// Ruta relativa original dentro de la bóveda.
    pub original_path: String,
    pub deleted_at_ms: i64,
    pub size: u64,
}

/// Carpeta de la papelera para una bóveda concreta.
pub fn trash_root(app_data: &Path, vault_fingerprint: u64) -> PathBuf {
    app_data
        .join(TRASH_DIRECTORY)
        .join(format!("{vault_fingerprint:016x}"))
}

/// Slug seguro para el nombre del archivo: sin separadores ni caracteres de
/// control, acotado. Nunca decide la ruta (siempre cuelga de la papelera).
pub fn sanitize_slug(title: &str) -> String {
    let slug: String = title
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = slug.trim_matches('-');
    let out: String = trimmed.chars().take(60).collect();
    if out.is_empty() {
        "nota".to_string()
    } else {
        out
    }
}

pub fn content_file_name(deleted_at_ms: i64, title: &str) -> String {
    format!("{deleted_at_ms}-{}.md", sanitize_slug(title))
}

pub fn metadata_file_name(content_file: &str) -> String {
    format!("{content_file}.json")
}

pub fn is_expired(entry: &TrashEntry, now_ms: i64, retention_ms: i64) -> bool {
    now_ms.saturating_sub(entry.deleted_at_ms) >= retention_ms
}

pub fn serialize_entry(entry: &TrashEntry) -> Result<String, String> {
    serde_json::to_string_pretty(entry).map_err(|error| error.to_string())
}

pub fn parse_entry(json: &str) -> Option<TrashEntry> {
    let entry: TrashEntry = serde_json::from_str(json).ok()?;
    if entry.file.is_empty()
        || !entry.file.ends_with(".md")
        || entry.file.contains(['/', '\\'])
        || entry.original_path.is_empty()
    {
        return None;
    }
    Some(entry)
}

/// Guarda una nota borrada. Best-effort: el llamador puede ignorar el error.
pub fn keep_entry(root: &Path, title: &str, original_path: &str, content: &str, now_ms: i64) -> Result<TrashEntry, String> {
    fs::create_dir_all(root).map_err(|error| error.to_string())?;
    let file = content_file_name(now_ms, title);
    let entry = TrashEntry {
        file: file.clone(),
        title: title.to_string(),
        original_path: original_path.replace('\\', "/"),
        deleted_at_ms: now_ms,
        size: content.len() as u64,
    };
    let content_path = root.join(&file);
    let temp_content = root.join(format!(".{file}.tmp"));
    fs::write(&temp_content, content.as_bytes()).map_err(|error| error.to_string())?;
    fs::rename(&temp_content, &content_path).map_err(|error| error.to_string())?;
    let metadata_path = root.join(metadata_file_name(&file));
    let temp_metadata = root.join(format!(".{}.json.tmp", file));
    fs::write(&temp_metadata, serialize_entry(&entry)?).map_err(|error| error.to_string())?;
    fs::rename(&temp_metadata, &metadata_path).map_err(|error| error.to_string())?;
    Ok(entry)
}

/// Entradas válidas de la papelera, de la más reciente a la más antigua.
pub fn list_entries(root: &Path) -> Result<Vec<TrashEntry>, String> {
    let mut entries = Vec::new();
    let read_dir = match fs::read_dir(root) {
        Ok(read_dir) => read_dir,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(entries),
        Err(error) => return Err(error.to_string()),
    };
    for item in read_dir.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".md.json") {
            continue;
        }
        let Ok(json) = fs::read_to_string(item.path()) else {
            continue;
        };
        let Some(entry) = parse_entry(&json) else {
            continue;
        };
        if root.join(&entry.file).is_file() {
            entries.push(entry);
        }
    }
    entries.sort_by(|left, right| right.deleted_at_ms.cmp(&left.deleted_at_ms));
    Ok(entries)
}

/// Lee contenido y metadatos de una entrada concreta.
pub fn read_entry(root: &Path, file: &str) -> Result<(TrashEntry, String), String> {
    if file.is_empty() || file.contains(['/', '\\']) || !file.ends_with(".md") {
        return Err("Entrada de papelera no válida.".to_string());
    }
    let metadata = fs::read_to_string(root.join(metadata_file_name(file)))
        .map_err(|error| error.to_string())?;
    let entry = parse_entry(&metadata).ok_or_else(|| "Metadatos de papelera no válidos.".to_string())?;
    if entry.file != file {
        return Err("Metadatos de papelera no coinciden con la entrada.".to_string());
    }
    let content = fs::read_to_string(root.join(file)).map_err(|error| error.to_string())?;
    Ok((entry, content))
}

pub fn remove_entry(root: &Path, file: &str) -> Result<(), String> {
    if file.is_empty() || file.contains(['/', '\\']) {
        return Err("Entrada de papelera no válida.".to_string());
    }
    let content = root.join(file);
    let metadata = root.join(metadata_file_name(file));
    if content.exists() {
        fs::remove_file(&content).map_err(|error| error.to_string())?;
    }
    if metadata.exists() {
        fs::remove_file(&metadata).map_err(|error| error.to_string())?;
    }
    Ok(())
}

/// Purga las entradas con más de `retention_ms` (7 días por defecto) y las
/// entradas corruptas u huérfanas. Devuelve cuántas se borraron.
pub fn purge_expired(root: &Path, now_ms: i64, retention_ms: i64) -> Result<usize, String> {
    let mut removed = 0;
    let read_dir = match fs::read_dir(root) {
        Ok(read_dir) => read_dir,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(0),
        Err(error) => return Err(error.to_string()),
    };
    for item in read_dir.flatten() {
        let name = item.file_name().to_string_lossy().into_owned();
        if !name.ends_with(".md.json") {
            continue;
        }
        let keep = fs::read_to_string(item.path())
            .ok()
            .and_then(|json| parse_entry(&json))
            .is_some_and(|entry| !is_expired(&entry, now_ms, retention_ms));
        if !keep {
            let file = name.trim_end_matches(".json");
            let _ = remove_entry(root, file);
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn test_root(label: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!(
            "sinnotas-trash-{label}-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn slugs_are_safe_and_bounded() {
        assert_eq!(sanitize_slug("../../etc/passwd"), "etc-passwd");
        assert_eq!(sanitize_slug("  "), "nota");
        assert!(sanitize_slug(&"a".repeat(200)).len() <= 60);
        assert!(!content_file_name(1, "../x").contains('/'));
    }

    #[test]
    fn entries_round_trip_and_expire() {
        let root = test_root("roundtrip");
        let entry = keep_entry(&root, "Nota", "pages/Nota.md", "hola", 1_000).unwrap();
        assert_eq!(entry.size, 4);
        let listed = list_entries(&root).unwrap();
        assert_eq!(listed, vec![entry.clone()]);
        let (read, content) = read_entry(&root, &entry.file).unwrap();
        assert_eq!(read, entry);
        assert_eq!(content, "hola");
        assert!(!is_expired(&entry, 1_000 + RETENTION_MS - 1, RETENTION_MS));
        assert!(is_expired(&entry, 1_000 + RETENTION_MS, RETENTION_MS));
        remove_entry(&root, &entry.file).unwrap();
        assert!(list_entries(&root).unwrap().is_empty());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn corrupt_metadata_is_ignored_and_purged() {
        let root = test_root("corrupt");
        fs::write(root.join("1-x.md"), "contenido").unwrap();
        fs::write(root.join("1-x.md.json"), "{no-json").unwrap();
        assert!(list_entries(&root).unwrap().is_empty());
        assert_eq!(purge_expired(&root, 10, RETENTION_MS).unwrap(), 1);
        assert!(!root.join("1-x.md").exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn purge_respects_retention() {
        let root = test_root("purge");
        let old = keep_entry(&root, "Vieja", "pages/Vieja.md", "a", 0).unwrap();
        let recent = keep_entry(&root, "Nueva", "pages/Nueva.md", "b", RETENTION_MS).unwrap();
        assert_eq!(purge_expired(&root, RETENTION_MS + 1, RETENTION_MS).unwrap(), 1);
        let listed = list_entries(&root).unwrap();
        assert_eq!(listed, vec![recent]);
        assert!(!root.join(old.file).exists());
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn read_entry_rejects_path_tricks() {
        let root = test_root("tricks");
        assert!(read_entry(&root, "../x.md").is_err());
        assert!(read_entry(&root, "x.txt").is_err());
        fs::remove_dir_all(root).unwrap();
    }
}
