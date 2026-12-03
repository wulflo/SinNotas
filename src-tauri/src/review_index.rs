//! Índice derivado del historial de repasos guardado en cada nota Markdown.
//!
//! El Markdown es la fuente de verdad; este `.bin` es una caché reconstruible.
//! No se sincroniza entre dispositivos.

use crate::VaultStorage;
use bincode::Options;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, hash_map::DefaultHasher};
use std::hash::{Hash, Hasher};
use std::sync::Arc;

pub const SCHEMA_VERSION: u32 = 1;
pub const RELATIVE_PATH: &str = ".sinnotas/progress/reviews-index.bin";
pub const MAX_INDEX_BYTES: u64 = 256 * 1024 * 1024;
const MAX_ENTRIES: usize = 50_000;

const REVIEW_LOG_OPEN: &str = "<!-- SINNOTAS-REVIEW-LOG:v1";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    Applied,
    Undone,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewIndexEntry {
    pub id: String,
    pub at: String,
    pub date: String,
    pub device_id: String,
    pub updated_at: String,
    pub state: ReviewState,
    pub card_id: String,
    pub block_id: String,
    #[serde(default)]
    pub card_fingerprint: Option<String>,
    pub rating: u8,
    /// JSON serializado como texto: bincode no soporta `serde_json::Value`.
    pub before: String,
    pub after: String,
    pub page_path: String,
    pub page_title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewIndexFile {
    pub schema_version: u32,
    pub vault_fingerprint: u64,
    #[serde(default)]
    pub built_by_device: Option<String>,
    pub entries: Vec<ReviewIndexEntry>,
    #[serde(default)]
    pub by_day: BTreeMap<String, Vec<usize>>,
    #[serde(default)]
    pub by_month: BTreeMap<String, Vec<usize>>,
    #[serde(default)]
    pub by_card_id: BTreeMap<String, Vec<usize>>,
}

impl Default for ReviewIndexFile {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            vault_fingerprint: 0,
            built_by_device: None,
            entries: Vec::new(),
            by_day: BTreeMap::new(),
            by_month: BTreeMap::new(),
            by_card_id: BTreeMap::new(),
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReviewLogLine {
    id: String,
    at: String,
    date: String,
    device_id: String,
    updated_at: String,
    state: ReviewState,
    card_id: String,
    block_id: String,
    #[serde(default)]
    card_fingerprint: Option<String>,
    rating: u8,
    before: Value,
    after: Value,
}

impl ReviewIndexFile {
    pub fn is_usable(&self) -> bool {
        self.schema_version == SCHEMA_VERSION && self.entries.len() <= MAX_ENTRIES
    }

    pub fn rebuild(
        entries: Vec<ReviewIndexEntry>,
        vault_fingerprint: u64,
        built_by_device: Option<String>,
    ) -> Self {
        let mut sorted = entries;
        sorted.sort_by(|left, right| left.at.cmp(&right.at).then(left.id.cmp(&right.id)));
        let mut by_day: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        let mut by_month: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        let mut by_card_id: BTreeMap<String, Vec<usize>> = BTreeMap::new();
        for (index, entry) in sorted.iter().enumerate() {
            by_day.entry(entry.date.clone()).or_default().push(index);
            if entry.date.len() >= 7 {
                by_month
                    .entry(entry.date[..7].to_string())
                    .or_default()
                    .push(index);
            }
            by_card_id
                .entry(entry.card_id.clone())
                .or_default()
                .push(index);
        }
        Self {
            schema_version: SCHEMA_VERSION,
            vault_fingerprint,
            built_by_device,
            entries: sorted,
            by_day,
            by_month,
            by_card_id,
        }
    }

    pub fn to_bytes(&self) -> Result<Vec<u8>, String> {
        bincode::options()
            .with_fixint_encoding()
            .allow_trailing_bytes()
            .serialize(self)
            .map_err(|error| error.to_string())
    }

    pub fn from_bytes(bytes: &[u8]) -> Option<Self> {
        let decoded: Self = bincode::options()
            .with_fixint_encoding()
            .allow_trailing_bytes()
            .deserialize(bytes)
            .ok()?;
        decoded.is_usable().then_some(decoded)
    }

    pub fn to_json(&self) -> Result<String, String> {
        serde_json::to_string(self).map_err(|error| error.to_string())
    }
}

fn valid_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return false;
    }
    let digits = [0usize, 1, 2, 3, 5, 6, 8, 9];
    if !digits.iter().all(|index| bytes[*index].is_ascii_digit()) {
        return false;
    }
    let month: u32 = value[5..7].parse().unwrap_or(0);
    let day: u32 = value[8..10].parse().unwrap_or(0);
    (1..=12).contains(&month) && (1..=31).contains(&day)
}

fn valid_line(line: &ReviewLogLine) -> bool {
    !line.id.is_empty()
        && line.id.len() <= 128
        && !line.device_id.is_empty()
        && line.device_id.len() <= 128
        && !line.card_id.is_empty()
        && !line.block_id.is_empty()
        && !line.at.is_empty()
        && !line.updated_at.is_empty()
        && valid_date(&line.date)
        && (1..=4).contains(&line.rating)
        && line.before.is_object()
        && line.after.is_object()
}

/** Parsea el bloque de historial de una nota. Marcadores ambiguos se rechazan. */
pub fn parse_review_log(
    raw: &str,
    page_path: &str,
    page_title: &str,
) -> Result<Vec<ReviewIndexEntry>, String> {
    let mut opens = 0usize;
    let mut closes = 0usize;
    let mut in_log = false;
    let mut entries = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed == REVIEW_LOG_OPEN {
            opens += 1;
            in_log = true;
            continue;
        }
        if trimmed == "-->" {
            closes += 1;
            in_log = false;
            continue;
        }
        if !in_log || trimmed.is_empty() {
            continue;
        }
        let line_value: ReviewLogLine = serde_json::from_str(trimmed)
            .map_err(|_| "línea de historial no válida".to_string())?;
        if !valid_line(&line_value) {
            continue;
        }
        entries.push(ReviewIndexEntry {
            id: line_value.id,
            at: line_value.at,
            date: line_value.date,
            device_id: line_value.device_id,
            updated_at: line_value.updated_at,
            state: line_value.state,
            card_id: line_value.card_id,
            block_id: line_value.block_id,
            card_fingerprint: line_value.card_fingerprint,
            rating: line_value.rating,
            before: serde_json::to_string(&line_value.before)
                .map_err(|error| error.to_string())?,
            after: serde_json::to_string(&line_value.after)
                .map_err(|error| error.to_string())?,
            page_path: page_path.to_string(),
            page_title: page_title.to_string(),
        });
    }
    if opens != 1 || closes != 1 {
        return Err("bloque de historial ambiguo".to_string());
    }
    Ok(entries)
}

fn hash_notes(notes: &[(String, String)]) -> u64 {
    let mut hasher = DefaultHasher::new();
    for (path, content) in notes {
        path.hash(&mut hasher);
        content.hash(&mut hasher);
    }
    hasher.finish()
}

pub async fn rebuild_from_storage(
    storage: &Arc<dyn VaultStorage>,
) -> Result<ReviewIndexFile, String> {
    let notes = storage.list_notes().await?;
    let mut entries = Vec::new();
    let mut hashed = Vec::new();
    for note in notes {
        if !note.relative_path.ends_with(".md") {
            continue;
        }
        let raw = match storage.read_note(&note.relative_path).await {
            Ok(raw) => raw,
            Err(error) => {
                eprintln!("No se pudo leer {} para el índice de repasos: {error}", note.relative_path);
                continue;
            }
        };
        hashed.push((note.relative_path.clone(), raw.clone()));
        let title = std::path::Path::new(&note.relative_path)
            .file_stem()
            .and_then(|value| value.to_str())
            .unwrap_or(&note.relative_path)
            .to_string();
        match parse_review_log(&raw, &note.relative_path, &title) {
            Ok(mut parsed) => entries.append(&mut parsed),
            Err(error) => eprintln!("Historial de repasos ignorado en {}: {error}", note.relative_path),
        }
    }
    Ok(ReviewIndexFile::rebuild(
        entries,
        hash_notes(&hashed),
        None,
    ))
}

pub async fn load_from_storage(
    storage: &Arc<dyn VaultStorage>,
    device_id: Option<&str>,
) -> Result<Option<ReviewIndexFile>, String> {
    if let Some(bytes) = storage.read_internal_file(RELATIVE_PATH).await? {
        if let Some(index) = ReviewIndexFile::from_bytes(&bytes) {
            let compatible = match (&index.built_by_device, device_id) {
                (Some(built), Some(current)) => built == current,
                (Some(_), None) => false,
                _ => true,
            };
            if compatible {
                return Ok(Some(index));
            }
        }
    }
    let mut index = rebuild_from_storage(storage).await?;
    index.built_by_device = device_id.map(str::to_string);
    storage.write_internal_file(RELATIVE_PATH, &index.to_bytes()?).await?;
    Ok(Some(index))
}

pub async fn rebuild_and_save(
    storage: &Arc<dyn VaultStorage>,
    device_id: Option<&str>,
) -> Result<ReviewIndexFile, String> {
    let mut index = rebuild_from_storage(storage).await?;
    index.built_by_device = device_id.map(str::to_string);
    storage.write_internal_file(RELATIVE_PATH, &index.to_bytes()?).await?;
    Ok(index)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn line(id: &str, date: &str, card_id: &str) -> String {
        format!(
            "{{\"id\":\"{id}\",\"at\":\"2026-12-02T20:00:00.000Z\",\"date\":\"{date}\",\"deviceId\":\"dev-1\",\"updatedAt\":\"2026-12-02T20:00:00.000Z\",\"state\":\"applied\",\"cardId\":\"{card_id}\",\"blockId\":\"b-1\",\"rating\":3,\"before\":{{\"stability\":1}},\"after\":{{\"stability\":2}}}}"
        )
    }

    #[test]
    fn parsea_eventos_del_bloque() {
        let raw = format!(
            "Pregunta #card\n{REVIEW_LOG_OPEN}\n{}\n{}\n-->\n",
            line("a", "2026-12-02", "card-a"),
            line("b", "2026-12-03", "card-b")
        );
        let entries = parse_review_log(&raw, "pages/A.md", "A").unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].page_path, "pages/A.md");
    }

    #[test]
    fn rechaza_bloques_ambiguo() {
        let raw = format!("{REVIEW_LOG_OPEN}\n{}\n", line("a", "2026-12-02", "card-a"));
        assert!(parse_review_log(&raw, "pages/A.md", "A").is_err());
    }

    #[test]
    fn bincode_round_trip_y_schema_stale() {
        let index = ReviewIndexFile::rebuild(
            vec![ReviewIndexEntry {
                id: "a".into(),
                at: "2026-12-02T20:00:00.000Z".into(),
                date: "2026-12-02".into(),
                device_id: "dev-1".into(),
                updated_at: "2026-12-02T20:00:00.000Z".into(),
                state: ReviewState::Applied,
                card_id: "card-a".into(),
                block_id: "b-1".into(),
                card_fingerprint: None,
                rating: 3,
                before: "{}".into(),
                after: "{}".into(),
                page_path: "pages/A.md".into(),
                page_title: "A".into(),
            }],
            7,
            Some("dev-1".into()),
        );
        let bytes = index.to_bytes().unwrap();
        let decoded = ReviewIndexFile::from_bytes(&bytes).unwrap();
        assert_eq!(decoded.entries.len(), 1);
        assert_eq!(decoded.by_day.get("2026-12-02").unwrap().len(), 1);
        assert_eq!(decoded.by_card_id.get("card-a").unwrap().len(), 1);

        let mut stale = decoded;
        stale.schema_version = SCHEMA_VERSION + 1;
        assert!(ReviewIndexFile::from_bytes(&stale.to_bytes().unwrap()).is_none());
    }
}
