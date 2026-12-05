//! Derivado indexado de flashcards, en espejo con
//! `src/views/flashcard-index-contract.ts`.
//!
//! Markdown es la fuente de verdad: este archivo es solo una caché que se
//! puede borrar y reconstruir. Vive en
//! `<vault>/.sinnotas/repetition/cards-index.bin` y se serializa con bincode.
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
pub const SCHEMA_VERSION: u32 = 2;
pub const RELATIVE_PATH: &str = ".sinnotas/repetition/cards-index.bin";
/// Cota defensiva: 100.000 tarjetas × ~512 B ≈ 50 MB; 256 MB es holgura.
const MAX_INDEX_BYTES: u64 = 256 * 1024 * 1024;
const MAX_ENTRIES: usize = 1_000_000;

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
    pub difficulty: f64,
    pub reps: u32,
    pub search_text: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardIndexFile {
    pub schema_version: u32,
    pub vault_fingerprint: u64,
    pub entries: HashMap<String, CardIndexEntry>,
}

impl Default for CardIndexFile {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            vault_fingerprint: 0,
            entries: HashMap::new(),
        }
    }
}

impl CardIndexFile {
    /// Un archivo de otra versión o con demasiadas entradas no se usa.
    pub fn is_usable(&self) -> bool {
        self.schema_version == SCHEMA_VERSION && self.entries.len() <= MAX_ENTRIES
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
        let mut selected: Vec<(&String, i64)> = self
            .entries
            .iter()
            .filter(|(id, entry)| {
                if id.is_empty() {
                    return false;
                }
                if let Some(titles) = allowed_titles {
                    if !titles.contains(&entry.page_title) {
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
            .map(|(id, entry)| (id, entry.due))
            .collect();

        match query.order.as_str() {
            "due" => selected.sort_by(|left, right| {
                (left.1 == 0, left.1, &left.0).cmp(&(right.1 == 0, right.1, &right.0))
            }),
            _ => selected.sort_by(|left, right| left.0.cmp(right.0)),
        }

        let total = selected.len() as u64;
        let ids = selected
            .into_iter()
            .skip(query.offset)
            .take(query.limit)
            .map(|(id, _)| id.clone())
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
static PROPERTY_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?im)^[\t ]*([a-z0-9-]+)::[\t ]*(.*)$").expect("property regex"));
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
        } else if CLOZE_RE.is_match(&visible) {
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
        let property = |name: &str| -> f64 {
            properties
                .get(name)
                .and_then(|value| value.parse().ok())
                .unwrap_or(0.0)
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
            difficulty: property("card-d"),
            reps: property("card-reps") as u32,
            search_text,
        };
        result.push((card_id(page_path, &block.id), entry));
        for child in block.children.iter().rev() {
            stack.push(child);
        }
    }
    result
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
        index.entries.insert(
            "fc-1".to_string(),
            CardIndexEntry {
                page_path: "pages/Modelos de memoria.md".to_string(),
                page_title: "Modelos de memoria".to_string(),
                block_id: "b-1".to_string(),
                card_type: CardIndexCardType::Basic,
                fingerprint: 123_456,
                due: 1_700_000_000_000,
                stability: 4.8,
                difficulty: 5.2,
                reps: 3,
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
        assert_eq!(decoded.entries["fc-1"].card_type, CardIndexCardType::Basic);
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
        ];
        let entries = entries_from_blocks("pages/x.md", "x", &blocks);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].0, card_id("pages/x.md", "b-1"));
        assert_eq!(entries[0].1.card_type, CardIndexCardType::Basic);
        assert!(entries[0].1.due > 0);
        assert!((entries[0].1.stability - 4.8).abs() < f64::EPSILON);
        assert_eq!(entries[1].1.card_type, CardIndexCardType::Cloze);
        assert_eq!(entries[2].1.card_type, CardIndexCardType::ImageOcclusion);
    }

    #[test]
    fn query_filters_by_page_title_not_path() {
        let mut index = CardIndexFile::default();
        index.entries.insert(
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
                search_text: "modelos".into(),
            },
        );
        index.entries.insert(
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
            index.entries.insert(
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
