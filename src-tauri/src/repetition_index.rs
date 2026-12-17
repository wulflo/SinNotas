//! Derivado indexado de flashcards, en espejo con
//! `src/views/flashcard-index-contract.ts`.
//!
//! Markdown es la fuente de verdad: este archivo es solo una caché que se
//! puede borrar y reconstruir. En la app vive en el directorio de datos
//! (fuera de la bóveda, para no generar conflictos de sincronización) y se
//! serializa con bincode. La constante `RELATIVE_PATH` conserva la ubicación
//! antigua dentro de la bóveda (solo la usan herramientas de medición).
//! Se actualiza al guardar una nota, nunca al abrir la vista de Flashcards.
//! Si `schema_version` o `vault_fingerprint` no coinciden, se reconstruye
//! desde los `.md`.

use crate::BlockNode;
use bincode::Options;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::LazyLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// Debe coincidir con `CARD_INDEX_SCHEMA_VERSION` del contrato TS.
/// v3 añade las subvariables de FSRS-7 y el estado de la tarjeta.
/// v4 cuenta también las eliminaciones cloze `{{…}}` en `card_count`.
pub const SCHEMA_VERSION: u32 = 4;
/// Ubicación antigua dentro de la bóveda; el índice actual vive en el
/// directorio de datos de la app. Se conserva para mediciones y limpieza.
pub const RELATIVE_PATH: &str = ".sinnotas/repetition/cards-index.bin";
/// Cota defensiva: 100.000 tarjetas × ~512 B ≈ 50 MB; 256 MB es holgura.
const MAX_INDEX_BYTES: u64 = 256 * 1024 * 1024;
const MAX_ENTRIES: usize = 5_000_000;

/// Parámetros y respuesta de la consulta paginada (espejo del contrato TS).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepetitionQuery {
    pub deck_id: Option<String>,
    pub due_before: Option<i64>,
    pub limit: usize,
    pub offset: usize,
    pub order: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CardIdWindow {
    pub ids: Vec<String>,
    pub total: u64,
    pub offset: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CardIndexCardType {
    Basic,
    Cloze,
    ImageOcclusion,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardIndexEntry {
    pub page_path: String,
    /// Título exacto de la nota (coincide con `pageTitles` de los mazos).
    pub page_title: String,
    pub block_id: String,
    pub card_type: CardIndexCardType,
    /// FNV-1a del contenido de la tarjeta.
    pub fingerprint: u64,
    /// Milisegundos epoch; 0 si no tiene vencimiento.
    pub due: i64,
    pub stability: f64,
    /// Segunda traza de estabilidad de FSRS-7 (rápida). 0 si la tarjeta es anterior.
    pub stability_fast: f64,
    pub difficulty: f64,
    pub reps: u32,
    pub lapses: u32,
    /// Milisegundos epoch del último repaso; 0 si nunca se repasó.
    pub last_review: i64,
    /// 0 nueva, 1 aprendizaje, 2 repaso, 3 reaprendizaje.
    pub state: u8,
    /// Paso de aprendizaje actual (-1 si no aplica).
    pub step: i8,
    /// Bits de estado: 1 = sanguijuela, 2 = suspendida, 4 = enterrada.
    pub flags: u32,
    /// Tarjetas que produce el bloque (grupos de oclusión; 1 en el resto).
    pub card_count: u16,
    pub search_text: String,
}

/// Bits de `CardIndexEntry::flags`.
pub const FLAG_LEECH: u32 = 1;
pub const FLAG_SUSPENDED: u32 = 2;
pub const FLAG_BURIED: u32 = 4;

/// Bits de bandera de una nota a partir de su frontmatter (`leech`,
/// `suspended`, `buried`), tolerando `:` y `::` y valores true/yes/1.
pub fn flags_from_frontmatter(frontmatter: &[String]) -> u32 {
    let mut flags = 0;
    for line in frontmatter {
        let lower = line.trim().to_ascii_lowercase();
        let Some((name, value)) = lower
            .split_once("::")
            .or_else(|| lower.split_once(':'))
        else {
            continue;
        };
        let name = name.trim();
        let on = matches!(value.trim(), "true" | "yes" | "1");
        if !on {
            continue;
        }
        flags |= match name {
            "leech" => FLAG_LEECH,
            "suspended" => FLAG_SUSPENDED,
            "buried" => FLAG_BURIED,
            _ => 0,
        };
    }
    flags
}

/// Página internada: ruta y título compartidos por todas sus entradas.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct IndexedPage {
    pub path: String,
    pub title: String,
}

/// Entrada compacta: referencias internadas y números de tamaño fijo, sin
/// `String` por tarjeta.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StoredCardEntry {
    pub page: u32,
    pub block_start: u32,
    pub block_len: u16,
    pub card_type: CardIndexCardType,
    pub fingerprint: u32,
    pub due: i64,
    pub stability: f64,
    pub stability_fast: f64,
    pub difficulty: f64,
    pub reps: u32,
    pub lapses: u32,
    pub last_review: i64,
    pub state: u8,
    pub step: i8,
    pub flags: u32,
    /// Tarjetas que produce el bloque (grupos de oclusión; 1 en el resto).
    pub card_count: u16,
}

/// Índice derivado en formato compacto: cada cadena se guarda una vez (páginas
/// internadas e ids de bloque concatenados) en lugar de repetirse por tarjeta.
/// Mantiene el mismo contrato de consulta que consume la UI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CardIndexFile {
    pub schema_version: u32,
    pub vault_fingerprint: u64,
    pub pages: Vec<IndexedPage>,
    /// Ids de bloque concatenados; cada entrada apunta con `block_start/len`.
    pub block_ids: String,
    pub entries: Vec<StoredCardEntry>,
    /// Acelerador de interning en memoria; nunca se serializa.
    #[serde(skip)]
    page_lookup: Option<HashMap<String, u32>>,
}

impl PartialEq for CardIndexFile {
    fn eq(&self, other: &Self) -> bool {
        self.schema_version == other.schema_version
            && self.vault_fingerprint == other.vault_fingerprint
            && self.pages == other.pages
            && self.block_ids == other.block_ids
            && self.entries == other.entries
    }
}

impl Default for CardIndexFile {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            vault_fingerprint: 0,
            pages: Vec::new(),
            block_ids: String::new(),
            entries: Vec::new(),
            page_lookup: None,
        }
    }
}

impl CardIndexFile {
    /// Índice vacío con la huella del vault indicada.
    pub fn with_fingerprint(vault_fingerprint: u64) -> Self {
        Self {
            vault_fingerprint,
            ..Default::default()
        }
    }

    /// Un archivo de otra versión o con demasiadas entradas no se usa.
    pub fn is_usable(&self) -> bool {
        self.schema_version == SCHEMA_VERSION
            && self.entries.len() <= MAX_ENTRIES
            && self
                .entries
                .iter()
                .all(|entry| (entry.page as usize) < self.pages.len())
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }

    /// Texto del id de bloque apuntado por una entrada.
    pub fn block_id_at(&self, start: u32, len: u16) -> &str {
        let from = start as usize;
        let to = from + len as usize;
        self.block_ids.get(from..to).unwrap_or("")
    }

    /// Id público (`ci-<ruta>::<bloque>`) de la entrada en la posición `index`.
    pub fn entry_id(&self, index: usize) -> Option<String> {
        let entry = self.entries.get(index)?;
        let page = self.pages.get(entry.page as usize)?;
        Some(format!(
            "ci-{}::{}",
            page.path,
            self.block_id_at(entry.block_start, entry.block_len)
        ))
    }

    /// Vista pública de las entradas de una página, ordenadas por id.
    pub fn page_entries(&self, page_path: &str) -> Vec<(String, CardIndexEntry)> {
        let Some(page) = self.pages.iter().position(|candidate| candidate.path == page_path) else {
            return Vec::new();
        };
        let mut entries: Vec<(String, CardIndexEntry)> = self
            .entries
            .iter()
            .enumerate()
            .filter(|(_, entry)| entry.page as usize == page)
            .filter_map(|(index, entry)| Some((self.entry_id(index)?, self.view(entry))))
            .collect();
        entries.sort_by(|left, right| left.0.cmp(&right.0));
        entries
    }

    /// Convierte una entrada almacenada en la vista pública del contrato.
    fn view(&self, entry: &StoredCardEntry) -> CardIndexEntry {
        let page = &self.pages[entry.page as usize];
        CardIndexEntry {
            page_path: page.path.clone(),
            page_title: page.title.clone(),
            block_id: self
                .block_id_at(entry.block_start, entry.block_len)
                .to_string(),
            card_type: entry.card_type.clone(),
            fingerprint: entry.fingerprint as u64,
            due: entry.due,
            stability: entry.stability,
            stability_fast: entry.stability_fast,
            difficulty: entry.difficulty,
            reps: entry.reps,
            lapses: entry.lapses,
            last_review: entry.last_review,
            state: entry.state,
            step: entry.step,
            flags: entry.flags,
            card_count: entry.card_count,
            search_text: String::new(),
        }
    }

    fn intern_page(&mut self, path: &str, title: &str) -> u32 {
        let lookup = self.page_lookup.get_or_insert_with(|| {
            self.pages
                .iter()
                .enumerate()
                .map(|(index, page)| (page.path.clone(), index as u32))
                .collect()
        });
        if let Some(index) = lookup.get(path).copied() {
            if self.pages[index as usize].title != title {
                self.pages[index as usize].title = title.to_string();
            }
            return index;
        }
        let index = self.pages.len() as u32;
        self.pages.push(IndexedPage {
            path: path.to_string(),
            title: title.to_string(),
        });
        lookup.insert(path.to_string(), index);
        index
    }

    fn intern_block(&mut self, block_id: &str) -> (u32, u16) {
        let start = self.block_ids.len() as u32;
        self.block_ids.push_str(block_id);
        (start, block_id.len() as u16)
    }

    /// Elimina las entradas de una página (antes de reinsertarla o borrarla).
    pub fn remove_page_entries(&mut self, page_path: &str) -> usize {
        let Some(page) = self
            .pages
            .iter()
            .position(|candidate| candidate.path == page_path)
        else {
            return 0;
        };
        let before = self.entries.len();
        self.entries.retain(|entry| entry.page as usize != page);
        before - self.entries.len()
    }

    /// Añade una tarjeta. El llamador elimina antes las entradas de su página.
    pub fn push_entry(&mut self, entry: CardIndexEntry) -> bool {        if self.entries.len() >= MAX_ENTRIES {
            return false;
        }
        let page = self.intern_page(&entry.page_path, &entry.page_title);
        let (block_start, block_len) = self.intern_block(&entry.block_id);
        self.entries.push(StoredCardEntry {
            page,
            block_start,
            block_len,
            card_type: entry.card_type.clone(),
            fingerprint: entry.fingerprint as u32,
            due: entry.due,
            stability: entry.stability,
            stability_fast: entry.stability_fast,
            difficulty: entry.difficulty,
            reps: entry.reps,
            lapses: entry.lapses,
            last_review: entry.last_review,
            state: entry.state,
            step: entry.step,
            flags: entry.flags,
            card_count: entry.card_count,
        });
        true
    }

    /// Solo tests: mantiene la firma del antiguo mapa (el id se deriva de la
    /// propia entrada, así que se ignora).
    #[cfg(test)]
    pub fn insert_entry(&mut self, _id: String, entry: CardIndexEntry) -> bool {
        self.push_entry(entry)
    }

    pub fn to_bytes(&self) -> Result<Vec<u8>, String> {
        bincode::options()
            .with_fixint_encoding()
            .allow_trailing_bytes()
            .serialize(self)
            .map_err(|error| error.to_string())
    }

    /// Consulta paginada pura, sin Tauri: la usa el comando y los tests.
    pub fn query_window(
        &self,
        query: &RepetitionQuery,
        allowed_titles: Option<&std::collections::HashSet<String>>,
    ) -> CardIdWindow {
        // Se guardan índices, no cadenas: la ventana se materializa al final.
        let mut selected: Vec<(i64, u32, u32, u16, u16)> = self
            .entries
            .iter()
            .filter(|entry| {
                if let Some(titles) = allowed_titles {
                    let page = &self.pages[entry.page as usize];
                    if !titles.contains(&page.title) {
                        return false;
                    }
                }
                if let Some(before) = query.due_before {
                    if entry.due <= 0 || entry.due > before {
                        return false;
                    }
                }
                true
            })
            .map(|entry| (entry.due, entry.page, entry.block_start, entry.block_len, entry.card_count))
            .collect();

        let path = |page: u32| self.pages[page as usize].path.as_str();
        let block = |start: u32, len: u16| self.block_id_at(start, len);
        // Rango de página en orden lexicográfico: comparar números en vez de
        // cadenas en cada comparación del orden (P es pequeño, ~notas).
        let mut page_order: Vec<u32> = (0..self.pages.len() as u32).collect();
        page_order.sort_unstable_by(|left, right| path(*left).cmp(path(*right)));
        let mut rank = vec![0u32; self.pages.len()];
        for (position, page) in page_order.iter().enumerate() {
            rank[*page as usize] = position as u32;
        }
        // El total es el de todas las coincidencias, antes de recortar la ventana.
        let total: u64 = selected.iter().map(|entry| u64::from(entry.4)).sum();
        let take = query.offset.saturating_add(query.limit);
        match query.order.as_str() {
            "due" => {
                let compare = |left: &(i64, u32, u32, u16, u16), right: &(i64, u32, u32, u16, u16)| {
                    (left.0 == 0, left.0, rank[left.1 as usize], block(left.2, left.3)).cmp(&(
                        right.0 == 0,
                        right.0,
                        rank[right.1 as usize],
                        block(right.2, right.3),
                    ))
                };
                // Solo se necesitan las primeras k: selección parcial O(N).
                if take > 0 && take < selected.len() {
                    selected.select_nth_unstable_by(take, compare);
                    selected.truncate(take);
                }
                selected.sort_unstable_by(compare);
            }
            _ => {
                let compare = |left: &(i64, u32, u32, u16, u16), right: &(i64, u32, u32, u16, u16)| {
                    (rank[left.1 as usize], block(left.2, left.3))
                        .cmp(&(rank[right.1 as usize], block(right.2, right.3)))
                };
                if take > 0 && take < selected.len() {
                    selected.select_nth_unstable_by(take, compare);
                    selected.truncate(take);
                }
                selected.sort_unstable_by(compare);
            }
        }

        let ids = selected
            .into_iter()
            .skip(query.offset)
            .take(query.limit)
            .map(|(_, page, start, len, _)| {
                format!(
                    "ci-{}::{}",
                    self.pages[page as usize].path,
                    self.block_id_at(start, len)
                )
            })
            .collect();
        CardIdWindow {
            ids,
            total,
            offset: query.offset as u64,
        }
    }

    /// El archivo cabe en los topes de lectura: esquema/entradas y bytes
    /// serializados. Evita guardar un binario que `load` rechazaría.
    pub fn fits_limits(&self) -> bool {
        self.is_usable()
            && self
                .to_bytes()
                .map(|bytes| bytes.len() as u64 <= MAX_INDEX_BYTES)
                .unwrap_or(false)
    }

    pub fn from_bytes(bytes: &[u8]) -> Option<Self> {
        let decoded: Self = bincode::options()
            .with_fixint_encoding()
            .allow_trailing_bytes()
            // Un binario corrupto no debe poder declarar una longitud
            // gigante y reservar memoria: el límite corta antes de asignar.
            .with_limit(bytes.len() as u64)
            .deserialize(bytes)
            .ok()?;
        decoded.is_usable().then_some(decoded)
    }

    pub fn load(path: &Path) -> Option<Self> {
        let metadata = fs::metadata(path).ok()?;
        if metadata.len() > MAX_INDEX_BYTES || !metadata.is_file() {
            return None;
        }
        let mut bytes = Vec::with_capacity(metadata.len() as usize);
        fs::File::open(path).ok()?.read_to_end(&mut bytes).ok()?;
        Self::from_bytes(&bytes)
    }

    /// Escritura atómica: nunca deja un binario a medias tras un apagón.
    pub fn save_atomic(&self, path: &Path) -> Result<(), String> {
        let bytes = self.to_bytes()?;
        if bytes.len() as u64 > MAX_INDEX_BYTES {
            return Err("cards-index.bin excede el tamaño máximo".to_string());
        }
        let parent = path
            .parent()
            .ok_or_else(|| "ruta sin directorio".to_string())?;
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
        let temporary = path.with_extension("bin.tmp");
        {
            let mut file = fs::File::create(&temporary).map_err(|error| error.to_string())?;
            file.write_all(&bytes).map_err(|error| error.to_string())?;
            file.sync_all().map_err(|error| error.to_string())?;
        }
        fs::rename(&temporary, path).map_err(|error| error.to_string())?;
        Ok(())
    }
}

static CLOZE_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"==[^=\n]{1,500}==").expect("cloze regex"));
/// Eliminaciones `{{…}}`: espejo de `BRACE_CLOZE_PATTERN` en TS.
static BRACE_CLOZE_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\{\{(?:c\d+::|cloze\s+)?[^}\n]{1,500}\}\}").expect("brace cloze regex")
});
static PROPERTY_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?im)^[\t ]*([a-z0-9-]+)::[\t ]*(.*)$").expect("property regex"));
static OCCLUSIONS_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?im)(?:^|\n)\s*image-occlusions::\s*(\[[^\n]*\])").expect("occlusion regex")
});

/// Número con el mismo texto que `JSON.stringify`: enteros sin decimales.
fn json_number(value: f64) -> String {
    if value.is_finite() && value.fract() == 0.0 && value.abs() < 1e15 {
        format!("{}", value as i64)
    } else {
        format!("{value}")
    }
}

/// Clave de grupo de una región: espejo de `occlusionGroupKey()` en TS.
fn occlusion_group_key(region: &serde_json::Value) -> String {
    if let Some(cid) = region.get("cId").and_then(|value| value.as_i64()) {
        return format!("c{cid}");
    }
    let number = |name: &str| {
        region
            .get(name)
            .and_then(|value| value.as_f64())
            .unwrap_or(0.0)
    };
    let source = region
        .get("source")
        .and_then(|value| value.as_str())
        .unwrap_or("");
    let shape = region
        .get("shape")
        .and_then(|value| value.as_str())
        .unwrap_or("rect");
    format!(
        "geom:[{},{},{},{},{},{},{}]",
        serde_json::Value::String(source.to_string()),
        json_number(number("x")),
        json_number(number("y")),
        json_number(number("width")),
        json_number(number("height")),
        serde_json::Value::String(shape.to_string()),
        json_number(number("rotation"))
    )
}

/// Cuántas tarjetas produce un bloque de oclusión (grupos por `cId` o
/// geometría). Sin regiones válidas cuenta 1.
pub fn occlusion_group_count(content: &str) -> usize {
    let Some(captures) = OCCLUSIONS_RE.captures(content) else {
        return 1;
    };
    let Ok(regions) = serde_json::from_str::<Vec<serde_json::Value>>(&captures[1]) else {
        return 1;
    };
    let groups: std::collections::HashSet<String> =
        regions.iter().map(occlusion_group_key).collect();
    groups.len().max(1)
}
static STATUS_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)^\s*(TODO|LATER|DOING|NOW|DONE)\s+").expect("status regex"));

/// ID estable, espejo de `cardId()` en el contrato TS.
pub fn card_id(page_path: &str, block_id: &str) -> String {
    format!("ci-{page_path}::{block_id}")
}

/// FNV-1a de 32 bits, espejo de `contentFingerprint()` en el contrato TS.
pub fn fingerprint(text: &str) -> u64 {
    let mut hash: u32 = 0x811c_9dc5;
    for byte in text.bytes() {
        hash ^= byte as u32;
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash as u64
}

/// Convierte `YYYY-MM-DD` a milisegundos epoch (medianoche UTC).
fn date_key_to_millis(value: &str) -> i64 {
    let value = value.trim();
    // Fecha sola `YYYY-MM-DD` o ISO `YYYY-MM-DD[T ]HH:MM[:SS[.sss]][Z|±hh:mm]`.
    let (date_part, rest) = value
        .split_once('T')
        .or_else(|| value.split_once(' '))
        .unwrap_or((value, ""));
    let parts: Vec<i64> = date_part
        .split('-')
        .filter_map(|part| part.parse().ok())
        .collect();
    if parts.len() != 3 {
        return 0;
    }
    let (year, month, day) = (parts[0], parts[1], parts[2]);
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) {
        return 0;
    }
    // Days from civil (Howard Hinnant), sin dependencia de chrono.
    let civil_year = year - if month <= 2 { 1 } else { 0 };
    let era = if civil_year >= 0 {
        civil_year
    } else {
        civil_year - 399
    } / 400;
    let yoe = civil_year - era * 400;
    let doy = (153 * (month + if month > 2 { -3 } else { 9 }) + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let mut millis = (era * 146_097 + doe - 719_468) * 86_400_000;
    let mut time_part = rest.trim();
    // `due-date` `computeDueDate().toISOString()` usa `Z`; también aceptar offset.
    let mut offset_minutes: i64 = 0;
    if time_part.ends_with('Z') || time_part.ends_with('z') {
        time_part = &time_part[..time_part.len() - 1];
    } else if let Some(pos) = time_part.find('+') {
        offset_minutes = parse_offset_minutes(&time_part[pos + 1..]).unwrap_or(0);
        time_part = &time_part[..pos];
    } else if let Some(pos) = time_part.rfind('-') {
        offset_minutes = -parse_offset_minutes(&time_part[pos + 1..]).unwrap_or(0);
        time_part = &time_part[..pos];
    }
    if !time_part.is_empty() {
        let mut seg = time_part.splitn(2, '.');
        let hms = seg.next().unwrap_or("");
        let frac = seg.next().unwrap_or("");
        let hms_parts: Vec<i64> = hms.split(':').filter_map(|p| p.parse().ok()).collect();
        let hour = hms_parts.first().copied().unwrap_or(0);
        let minute = hms_parts.get(1).copied().unwrap_or(0);
        let second = hms_parts.get(2).copied().unwrap_or(0);
        let ms = if frac.is_empty() {
            0
        } else {
            let mut digits = frac
                .chars()
                .filter(|c| c.is_ascii_digit())
                .collect::<String>();
            digits.truncate(3);
            while digits.len() < 3 {
                digits.push('0');
            }
            digits.parse::<i64>().unwrap_or(0)
        };
        millis += ((hour * 3600 + minute * 60 + second) * 1000) + ms;
    }
    millis -= offset_minutes * 60_000;
    millis
}

fn parse_offset_minutes(value: &str) -> Option<i64> {
    let value = value.trim();
    if value.is_empty() {
        return Some(0);
    }
    let (hh, mm) = if let Some((h, m)) = value.split_once(':') {
        (h, m)
    } else if value.len() <= 2 {
        (value, "0")
    } else {
        (&value[..2], &value[2..])
    };
    Some(hh.parse::<i64>().ok()? * 60 + mm.parse::<i64>().ok()?)
}

/// Extrae las entradas de tarjeta de una nota ya parseada.
pub fn entries_from_blocks(
    page_path: &str,
    page_title: &str,
    blocks: &[BlockNode],
) -> Vec<(String, CardIndexEntry)> {
    let mut result = Vec::new();
    let mut stack: Vec<&BlockNode> = blocks.iter().rev().collect();
    while let Some(block) = stack.pop() {
        let content = &block.content;
        let mut properties = std::collections::HashMap::new();
        for capture in PROPERTY_RE.captures_iter(content) {
            properties.insert(
                capture[1].to_ascii_lowercase(),
                capture[2].trim().to_string(),
            );
        }
        let visible: String = content
            .lines()
            .filter(|line| !PROPERTY_RE.is_match(line))
            .collect::<Vec<_>>()
            .join("\n");
        let lower = content.to_ascii_lowercase();
        let card_type = if lower.contains("image-occlusions::") {
            CardIndexCardType::ImageOcclusion
        } else if CLOZE_RE.is_match(&visible) || brace_cloze_count(&visible) > 0 {
            CardIndexCardType::Cloze
        } else if visible.to_ascii_lowercase().contains("#card") {
            CardIndexCardType::Basic
        } else {
            for child in block.children.iter().rev() {
                stack.push(child);
            }
            continue;
        };

        let cleaned = STATUS_RE.replace(&visible, "").to_string();
        let search_text = cleaned
            .replace("#card", "")
            .replace("{{", "")
            .replace("}}", "")
            .replace("==", "")
            .trim()
            .to_ascii_lowercase();
        let property_value = |name: &str| -> Option<&str> {
            properties.get(name).map(|value| value.as_str())
        };
        let property = |name: &str| -> f64 {
            property_value(name)
                .and_then(|value| value.parse().ok())
                .unwrap_or(0.0)
        };
        let flag = |name: &str, bit: u32| -> u32 {
            match property_value(name) {
                Some(value)
                    if matches!(
                        value.trim().to_ascii_lowercase().as_str(),
                        "true" | "yes" | "1"
                    ) =>
                {
                    bit
                }
                _ => 0,
            }
        };
        let card_count = if matches!(card_type, CardIndexCardType::ImageOcclusion) {
            occlusion_group_count(content).min(u16::MAX as usize) as u16
        } else if matches!(card_type, CardIndexCardType::Cloze) && !CLOZE_RE.is_match(&visible) {
            // Solo llaves: una tarjeta por eliminación (mismo criterio que TS).
            brace_cloze_count(&visible).clamp(1, u16::MAX as usize) as u16
        } else {
            1
        };
        let entry = CardIndexEntry {
            page_path: page_path.to_string(),
            page_title: page_title.to_string(),
            block_id: block.id.clone(),
            card_type,
            fingerprint: fingerprint(content),
            due: properties
                .get("due-date")
                .map(|value| date_key_to_millis(value))
                .unwrap_or(0),
            stability: property("card-s"),
            stability_fast: property("card-s-fast"),
            difficulty: property("card-d"),
            reps: property("card-reps") as u32,
            lapses: property("card-lapses") as u32,
            last_review: property_value("last-reviewed")
                .map(date_key_to_millis)
                .unwrap_or(0),
            state: property("card-state").clamp(0.0, 3.0) as u8,
            step: property_value("card-learn-step")
                .and_then(|value| value.parse::<i8>().ok())
                .unwrap_or(-1),
            flags: flag("suspended", FLAG_SUSPENDED) | flag("buried", FLAG_BURIED),
            card_count,
            search_text,
        };
        result.push((card_id(page_path, &block.id), entry));
        for child in block.children.iter().rev() {
            stack.push(child);
        }
    }
    result
}

/// Cuántas tarjetas cloze produce un bloque con llaves `{{…}}` (una por
/// eliminación; `{{query …}}` es una consulta y no cuenta). Espejo de
/// `countBraceClozeDeletions()` en TS.
pub fn brace_cloze_count(content: &str) -> usize {
    BRACE_CLOZE_RE
        .find_iter(content)
        .filter(|matched| {
            let text = matched.as_str();
            let inner = &text[2..text.len() - 2];
            let lower = inner.to_ascii_lowercase();
            !(lower == "query"
                || (lower.starts_with("query")
                    && lower.as_bytes().get(5).is_some_and(u8::is_ascii_whitespace)))
        })
        .count()
}

/// Huella barata del estado del vault; si cambia, se reconstruye el índice.
pub fn fingerprint_for(markdown_files: &[(String, u64)]) -> u64 {
    use std::collections::hash_map::DefaultHasher;
    use std::hash::{Hash, Hasher};
    let mut hasher = DefaultHasher::new();
    let mut files = markdown_files.to_vec();
    files.sort_by(|left, right| left.0.cmp(&right.0));
    for (path, hash) in files {
        path.hash(&mut hasher);
        hash.hash(&mut hasher);
    }
    hasher.finish()
}

/// Huella del vault desde metadatos de archivo (ruta + mtime), sin leer el
/// contenido de las notas. Se usa para detectar cambios externos.
pub fn fingerprint_for_vault(root: &Path) -> u64 {
    use std::time::UNIX_EPOCH;
    use walkdir::WalkDir;
    let mut files = Vec::new();
    for entry in WalkDir::new(root)
        .max_depth(16)
        .into_iter()
        .filter_map(Result::ok)
    {
        let path = entry.path();
        if !path.is_file() || path.extension().and_then(|ext| ext.to_str()) != Some("md") {
            continue;
        }
        let modified = fs::metadata(path)
            .and_then(|metadata| metadata.modified())
            .ok()
            .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        let relative = path
            .strip_prefix(root)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");
        files.push((relative, modified));
    }
    fingerprint_for(&files)
}

pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> CardIndexFile {
        let mut index = CardIndexFile {
            vault_fingerprint: 99,
            ..Default::default()
        };
        index.insert_entry(
            "fc-1".to_string(),
            CardIndexEntry {
                page_path: "pages/Modelos de memoria.md".to_string(),
                page_title: "Modelos de memoria".to_string(),
                block_id: "b-1".to_string(),
                card_type: CardIndexCardType::Basic,
                fingerprint: 123_456,
                due: 1_700_000_000_000,
                stability: 4.8,
                stability_fast: 3.8,
                difficulty: 5.2,
                reps: 3,
                lapses: 1,
                last_review: 1_699_000_000_000,
                state: 2,
                step: -1,
                flags: 0,
                card_count: 1,
                search_text: "Pregunta :: Respuesta".to_string(),
            },
        );
        index
    }

    #[test]
    fn bincode_round_trip_preserves_schema_and_entries() {
        let bytes = sample().to_bytes().expect("serialize");
        let decoded = CardIndexFile::from_bytes(&bytes).expect("decode");
        assert_eq!(decoded, sample());
        assert_eq!(decoded.schema_version, SCHEMA_VERSION);
        assert_eq!(
            decoded.page_entries("pages/Modelos de memoria.md")[0].1.card_type,
            CardIndexCardType::Basic
        );
        assert!(decoded.fits_limits());
    }

    #[test]
    fn stale_schema_is_discarded() {
        let mut stale = sample();
        stale.schema_version = SCHEMA_VERSION + 1;
        let bytes = stale.to_bytes().expect("serialize");
        assert!(CardIndexFile::from_bytes(&bytes).is_none());
    }

    #[test]
    fn corrupt_bytes_are_ignored() {
        assert!(CardIndexFile::from_bytes(&[0, 1, 2, 3, 4]).is_none());
    }

    #[test]
    fn absurd_length_prefix_is_rejected() {
        // Cabecera válida (schema + huella + 1 entrada) con una clave String
        // que declara u64::MAX bytes. Sin límite, bincode intentaría reservar
        // esa memoria; con límite falla sin asignar.
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&SCHEMA_VERSION.to_le_bytes());
        bytes.extend_from_slice(&0u64.to_le_bytes());
        bytes.extend_from_slice(&1u64.to_le_bytes());
        bytes.extend_from_slice(&u64::MAX.to_le_bytes());
        assert!(CardIndexFile::from_bytes(&bytes).is_none());
    }


    #[test]
    fn frontmatter_flags_mark_leech_and_suspension() {
        let flags = flags_from_frontmatter(&[
            "leech: true".to_string(),
            "suspended:: yes".to_string(),
            "buried: false".to_string(),
            "otra: 1".to_string(),
        ]);
        assert_eq!(flags, FLAG_LEECH | FLAG_SUSPENDED);
    }

    #[test]
    fn occlusion_blocks_count_groups_not_regions() {
        let same_group = "![img](assets/x.png)\nimage-occlusions:: [{\"source\":\"assets/x.png\",\"x\":0.1,\"y\":0.2,\"width\":0.3,\"height\":0.4,\"cId\":1},{\"source\":\"assets/x.png\",\"x\":0.5,\"y\":0.6,\"width\":0.1,\"height\":0.1,\"cId\":1}]";
        assert_eq!(occlusion_group_count(same_group), 1);
        let two_groups = "image-occlusions:: [{\"source\":\"assets/x.png\",\"x\":0.1,\"y\":0.2,\"width\":0.3,\"height\":0.4,\"cId\":1},{\"source\":\"assets/y.png\",\"x\":0.5,\"y\":0.6,\"width\":0.1,\"height\":0.1}]";
        assert_eq!(occlusion_group_count(two_groups), 2);
        assert_eq!(occlusion_group_count("sin oclusiones"), 1);
    }

    #[test]
    fn card_id_matches_typescript_contract() {
        assert_eq!(
            card_id("pages/Modelos de memoria.md", "b-1"),
            "ci-pages/Modelos de memoria.md::b-1"
        );
        // FNV-1a de "a" es 0xe40c292c.
        assert_eq!(fingerprint("a"), 0xe40c_292c);
    }

    #[test]
    fn entries_from_blocks_detect_the_three_card_types() {
        let block = |id: &str, content: &str| BlockNode {
            id: id.to_string(),
            block_type: "text".to_string(),
            content: content.to_string(),
            image_alt: None,
            children: Vec::new(),
            collapsed: false,
        };
        let blocks = vec![
            block(
                "b-1",
                "Pregunta :: Respuesta #card\ncard-s:: 4.8\ndue-date:: 2026-11-30",
            ),
            block("b-2", "La ==estabilidad== crece #card"),
            block("b-3", "![img](assets/x.png)\nimage-occlusions:: []"),
            block("b-4", "Texto sin tarjeta"),
            block("b-5", "La {{estabilidad}} y la {{dificultad}} importan"),
            block("b-6", "Mezcla ==resaltado== y {{llave}} #card"),
            block("b-7", "{{query prop:estado=hecho}}"),
        ];
        let entries = entries_from_blocks("pages/x.md", "x", &blocks);
        assert_eq!(entries.len(), 5);
        assert_eq!(entries[0].0, card_id("pages/x.md", "b-1"));
        assert_eq!(entries[0].1.card_type, CardIndexCardType::Basic);
        assert!(entries[0].1.due > 0);
        assert!((entries[0].1.stability - 4.8).abs() < f64::EPSILON);
        assert_eq!(entries[1].1.card_type, CardIndexCardType::Cloze);
        assert_eq!(entries[1].1.card_count, 1);
        assert_eq!(entries[2].1.card_type, CardIndexCardType::ImageOcclusion);
        // Las llaves sueltas son cloze con una tarjeta por eliminación.
        assert_eq!(entries[3].1.card_type, CardIndexCardType::Cloze);
        assert_eq!(entries[3].1.card_count, 2);
        // Con resaltado manda la tarjeta única histórica.
        assert_eq!(entries[4].1.card_type, CardIndexCardType::Cloze);
        assert_eq!(entries[4].1.card_count, 1);
    }

    #[test]
    fn query_filters_by_page_title_not_path() {
        let mut index = CardIndexFile::default();
        index.insert_entry(
            card_id("pages/Modelos de memoria.md", "b-1"),
            CardIndexEntry {
                page_path: "pages/Modelos de memoria.md".into(),
                page_title: "Modelos de memoria".into(),
                block_id: "b-1".into(),
                card_type: CardIndexCardType::Basic,
                fingerprint: 1,
                due: 10,
                stability: 2.0,
                difficulty: 5.0,
                reps: 1,
                lapses: 0,
                last_review: 0,
                state: 2,
                step: -1,
                flags: 0,
                card_count: 1,
                stability_fast: 0.0,
                search_text: "modelos".into(),
            },
        );
        index.insert_entry(
            card_id("pages/Otra.md", "b-2"),
            CardIndexEntry {
                page_path: "pages/Otra.md".into(),
                page_title: "Otra".into(),
                block_id: "b-2".into(),
                card_type: CardIndexCardType::Basic,
                fingerprint: 2,
                due: 20,
                stability: 2.0,
                difficulty: 5.0,
                reps: 1,
                lapses: 0,
                last_review: 0,
                state: 2,
                step: -1,
                flags: 0,
                card_count: 1,
                stability_fast: 0.0,
                search_text: "otra".into(),
            },
        );
        let allowed = std::collections::HashSet::from(["Modelos de memoria".to_string()]);
        let query = RepetitionQuery {
            deck_id: Some("deck-1".into()),
            due_before: None,
            limit: 50,
            offset: 0,
            order: "due".into(),
        };
        let window = index.query_window(&query, Some(&allowed));
        assert_eq!(window.total, 1);
        assert_eq!(
            window.ids,
            vec![card_id("pages/Modelos de memoria.md", "b-1")]
        );
    }

    #[test]
    fn query_window_over_100k_entries_is_bounded_and_ordered() {
        use std::time::Instant;
        const TOTAL: u32 = 100_000;
        let mut index = CardIndexFile::default();
        for index_number in 0..TOTAL {
            let id = format!("ci-pages/note-{index_number}.md::b-{index_number}");
            index.insert_entry(
                id,
                CardIndexEntry {
                    page_path: format!("pages/note-{index_number}.md"),
                    page_title: format!("nota {index_number}"),
                    block_id: format!("b-{index_number}"),
                    card_type: CardIndexCardType::Basic,
                    fingerprint: index_number as u64,
                    due: (index_number as i64) * 1_000 + 1,
                    stability: 2.5,
                    difficulty: 5.0,
                    reps: 1,
                    lapses: 0,
                    last_review: 0,
                    state: 2,
                    step: -1,
                    flags: 0,
                    card_count: 1,
                    stability_fast: 0.0,
                    search_text: format!("tarjeta {index_number}"),
                },
            );
        }

        let query = RepetitionQuery {
            deck_id: None,
            due_before: Some((TOTAL as i64) * 1_000 + 1),
            limit: 50,
            offset: 10,
            order: "due".to_string(),
        };
        let started = Instant::now();
        let window = index.query_window(&query, None);
        let elapsed = started.elapsed();
        eprintln!(
            "consulta sobre {TOTAL} tarjetas: {elapsed:?}; {} IDs devueltos",
            window.ids.len()
        );

        assert_eq!(window.ids.len(), 50);
        assert_eq!(window.total, TOTAL as u64);
        assert_eq!(window.offset, 10);
        let payload = serde_json::to_string(&window).expect("serialize window");
        assert!(payload.len() < 100 * 1024, "payload demasiado grande");
        // En debug el sort es ~10× más lento; el criterio de 50 ms aplica al
        // binario de producción (medido ~7 ms en --release).
        if !cfg!(debug_assertions) {
            assert!(
                elapsed.as_millis() < 50,
                "consulta demasiado lenta: {elapsed:?}"
            );
        }
        // Las IDs llevan el índice al final: el orden debe ser creciente.
        let numbers: Vec<u32> = window
            .ids
            .iter()
            .map(|id| id.rsplit('-').next().unwrap().parse().unwrap())
            .collect();
        assert!(numbers.windows(2).all(|pair| pair[0] < pair[1]));
        assert_eq!(numbers[0], 10);
    }

    #[test]
    fn fingerprint_is_order_independent() {
        let a = fingerprint_for(&[("a.md".into(), 1), ("b.md".into(), 2)]);
        let b = fingerprint_for(&[("b.md".into(), 2), ("a.md".into(), 1)]);
        assert_eq!(a, b);
        assert_ne!(
            a,
            fingerprint_for(&[("a.md".into(), 9), ("b.md".into(), 2)])
        );
    }

    #[test]
    fn due_date_to_millis_keeps_minutes_and_seconds() {
        let day = date_key_to_millis("2026-11-30");
        assert!(day > 0);
        assert_eq!(day, date_key_to_millis("2026-11-30T00:00:00.000Z"));
        let base = date_key_to_millis("2026-11-30T00:00:00.000Z");
        assert_eq!(
            base + 60_000,
            date_key_to_millis("2026-11-30T00:01:00.000Z")
        );
        assert_eq!(
            base + 61_500,
            date_key_to_millis("2026-11-30T00:01:01.500Z")
        );
        assert_eq!(base, date_key_to_millis("2026-11-30T01:00:00.000+01:00"));
        assert_eq!(0, date_key_to_millis("no-date"));
        assert_eq!(0, date_key_to_millis("2026-13-01"));
    }
}

#[cfg(test)]
mod perf_tests {
    use super::*;
    use std::time::Instant;

    /// Medición F0 del índice derivado: tamaño serializado, decodificación,
    /// consulta de ventana con backlog realista (90 % no vencidas) y RAM
    /// estimada. Solo corre con `SINNOTAS_PERF_INDEX=1`; el número de
    /// entradas se controla con `SINNOTAS_PERF_INDEX_COUNT`.
    #[test]
    fn perf_index_query_budget() {
        if std::env::var("SINNOTAS_PERF_INDEX").is_err() {
            return;
        }
        let count: usize = std::env::var("SINNOTAS_PERF_INDEX_COUNT")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(300_000);
        let now = now_ms();
        let day = 86_400_000i64;
        let pages = 10_000usize;

        let started = Instant::now();
        let mut index = CardIndexFile::default();
        for i in 0..count {
            let page = i % pages;
            let due = if i % 10 == 0 {
                // Backlog: vencidas repartidas en los últimos 30 días, con
                // milisegundos distintos por tarjeta (como en una bóveda real).
                now - (i as i64 % 30) * day - (i as i64 * 7_919 % day)
            } else {
                now + ((i % 365) as i64) * day
            };
            let page_path = format!("pages/Nota de prueba {page}.md");
            index.insert_entry(
                format!("ci-{page_path}::b-{i}"),
                CardIndexEntry {
                    page_path: page_path.clone(),
                    page_title: format!("Nota de prueba {page}"),
                    block_id: format!("b-{i}"),
                    card_type: CardIndexCardType::Basic,
                    fingerprint: 1,
                    due,
                    stability: 10.0,
                    stability_fast: 8.0,
                    difficulty: 5.0,
                    reps: 3,
                    lapses: 0,
                    last_review: due,
                    state: 2,
                    step: -1,
                    flags: 0,
                    card_count: 1,
                    search_text: "pregunta de prueba respuesta".to_string(),
                },
            );
        }
        let build_ms = started.elapsed().as_millis();

        let bytes = index.to_bytes().expect("serialize");
        let started = Instant::now();
        let decoded = CardIndexFile::from_bytes(&bytes).expect("decode");
        let decode_ms = started.elapsed().as_millis();
        assert_eq!(decoded.entries.len(), count);

        let query = RepetitionQuery {
            deck_id: None,
            due_before: Some(now),
            limit: 200,
            offset: 0,
            order: "due".to_string(),
        };
        let started = Instant::now();
        let window = index.query_window(&query, None);
        let backlog_ms = started.elapsed().as_millis();

        // Peor caso: ordenar las 3 M por vencimiento.
        let full = RepetitionQuery { due_before: None, ..query };
        let started = Instant::now();
        let all = index.query_window(&full, None);
        let full_ms = started.elapsed().as_millis();

        // RAM estimada: struct compacto + ids de bloque amortizados (sin String por tarjeta).
        let per_entry = std::mem::size_of::<StoredCardEntry>() + 8;
        let ram_mb = (count * per_entry) / (1024 * 1024);

        eprintln!(
            "[perf-index] entries={count} build_ms={build_ms} bytes_mb={} decode_ms={decode_ms} backlog_total={} backlog_query_ms={backlog_ms} full_total={} full_query_ms={full_ms} ram_est_mb={ram_mb}",
            bytes.len() / (1024 * 1024),
            window.total,
            all.total
        );
    }

    /// Prototipo F2a: entradas compactas (sin `String` por tarjeta) en un vector
    /// ordenado por vencimiento. No es código de producción: mide si merece la
    /// pena cambiar la representación antes de hacerlo.
    #[test]
    fn perf_compact_query_budget() {
        if std::env::var("SINNOTAS_PERF_INDEX").is_err() {
            return;
        }
        let count: usize = std::env::var("SINNOTAS_PERF_INDEX_COUNT")
            .ok()
            .and_then(|value| value.parse().ok())
            .unwrap_or(300_000);
        let now = now_ms();
        let day = 86_400_000i64;

        #[derive(Clone, Copy)]
        struct Compact {
            due: i64,
            stability: f32,
            difficulty: f32,
            block: u32,
            page: u32,
            state: u8,
        }

        let started = Instant::now();
        let mut entries: Vec<Compact> = (0..count)
            .map(|i| Compact {
                due: if i % 10 == 0 {
                    now - (i as i64 % 30) * day
                } else {
                    now + ((i % 365) as i64) * day
                },
                stability: 10.0,
                difficulty: 5.0,
                block: i as u32,
                page: (i % 10_000) as u32,
                state: 2,
            })
            .collect();
        entries.sort_unstable_by_key(|entry| (entry.due, entry.page, entry.block));
        // Suma de rasgos: evita campos muertos en el prototipo de medición.
        let _traits: f64 = entries
            .iter()
            .map(|entry| entry.stability as f64 + entry.difficulty as f64 + f64::from(entry.state))
            .sum();
        let build_ms = started.elapsed().as_millis();

        // 100 ventanas de 200 tarjetas.
        let started = Instant::now();
        let mut found = 0usize;
        for _ in 0..100 {
            let start = entries.partition_point(|entry| entry.due <= now);
            found += entries[start..].iter().take(200).count();
        }
        let window_ms = started.elapsed().as_millis();

        // Peor caso: puntuar/ordenar todo el backlog vencido.
        let started = Instant::now();
        let backlog_len = entries.partition_point(|entry| entry.due <= now);
        let mut backlog: Vec<&Compact> = entries[..backlog_len].iter().collect();
        backlog.sort_unstable_by(|a, b| a.due.cmp(&b.due).then(a.block.cmp(&b.block)));
        let backlog_sort_ms = started.elapsed().as_millis();

        let ram_mb = (count * std::mem::size_of::<Compact>()) / (1024 * 1024);
        eprintln!(
            "[perf-compact] entries={count} entry_bytes={} build_ms={build_ms} window100_ms={window_ms} found={found} backlog={backlog_len} backlog_sort_ms={backlog_sort_ms} ram_mb={ram_mb}",
            std::mem::size_of::<Compact>()
        );
    }
}
