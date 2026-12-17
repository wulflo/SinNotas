//! Purga destructiva única del historial viejo de repasos (F3).
//!
//! Elimina bloques `<!-- SINNOTAS-REVIEW-LOG:v1 ... -->` de las notas
//! conservando BOM, CRLF/LF, frontmatter y texto exterior, y borra los JSON/bin
//! legacy de `.sinnotas/progress/`. No hay migración, no hay backup, no se leen
//! eventos antiguos y no se agrega nada a `review-stats.txt`.
//!
//! Procesa notas en lotes ≤40 con progreso y cancelación.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::VaultStorage;

pub const LEGACY_REVIEW_LOG_MARKER: &str = "SINNOTAS-REVIEW-LOG:v1";
pub const LEGACY_REVIEW_LOG_OPEN: &str = "<!-- SINNOTAS-REVIEW-LOG:v1";
pub const LEGACY_REVIEW_LOG_CLOSE: &str = "-->";

pub const BATCH_SIZE: usize = 40;
pub const PROGRESS_EVENT: &str = "legacy-review-purge-progress";

pub const LEGACY_REVIEWS_SHARD_DIR: &str = ".sinnotas/progress/reviews";
pub const LEGACY_REVIEWS_JSON_PATH: &str = ".sinnotas/progress/reviews.json";
pub const LEGACY_REVIEWS_ORPHANS_PATH: &str = ".sinnotas/progress/reviews-orphans.json";
pub const LEGACY_REVIEW_LOG_BACKUP_PATH: &str = ".sinnotas/progress/review-log-backup.json";
pub const LEGACY_REVIEWS_INDEX_BIN_PATH: &str = ".sinnotas/progress/reviews-index.bin";

static CANCELLED: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize)]
pub struct LegacyReviewPurgeProgress {
    pub total: usize,
    pub processed: usize,
    #[serde(rename = "changedNotes")]
    pub changed_notes: usize,
    #[serde(rename = "removedBlocks")]
    pub removed_blocks: usize,
    pub batch: usize,
    #[serde(rename = "batchSize")]
    pub batch_size: usize,
    pub cancelled: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct LegacyReviewPurgeResult {
    #[serde(rename = "totalNotes")]
    pub total_notes: usize,
    #[serde(rename = "processedNotes")]
    pub processed_notes: usize,
    #[serde(rename = "changedNotes")]
    pub changed_notes: usize,
    #[serde(rename = "removedBlocks")]
    pub removed_blocks: usize,
    pub batches: usize,
    pub cancelled: bool,
    #[serde(rename = "deletedFiles")]
    pub deleted_files: Vec<String>,
}

pub fn is_cancelled() -> bool {
    CANCELLED.load(Ordering::SeqCst)
}

pub fn reset_cancellation() {
    CANCELLED.store(false, Ordering::SeqCst);
}

#[derive(Clone)]
struct PreservedLine {
    text: String,
    eol: String,
}

fn split_bom(content: &str) -> (String, &str) {
    if let Some(stripped) = content.strip_prefix('\u{FEFF}') {
        ("\u{FEFF}".to_string(), stripped)
    } else {
        (String::new(), content)
    }
}

fn split_lines_preserving_eol(text: &str) -> Vec<PreservedLine> {
    let mut lines = Vec::new();
    let mut start = 0usize;
    let bytes = text.as_bytes();
    let mut index = 0usize;
    while index < text.len() {
        if index + 1 < bytes.len() && bytes[index] == b'\r' && bytes[index + 1] == b'\n' {
            lines.push(PreservedLine {
                text: text[start..index].to_string(),
                eol: "\r\n".to_string(),
            });
            index += 2;
            start = index;
        } else if bytes[index] == b'\n' {
            lines.push(PreservedLine {
                text: text[start..index].to_string(),
                eol: "\n".to_string(),
            });
            index += 1;
            start = index;
        } else {
            index += 1;
        }
    }
    lines.push(PreservedLine {
        text: text[start..].to_string(),
        eol: String::new(),
    });
    lines
}

fn join_lines(lines: &[PreservedLine]) -> String {
    let mut out = String::new();
    for line in lines {
        out.push_str(&line.text);
        out.push_str(&line.eol);
    }
    out
}

fn is_marker_line(line: &PreservedLine, marker: &str) -> bool {
    line.text.trim() == marker
}

fn is_blank_line(line: &PreservedLine) -> bool {
    line.text.trim().is_empty()
}

/// Elimina el bloque `<!-- SINNOTAS-REVIEW-LOG:v1 ... -->` conservando todo lo demás.
/// Si el bloque es ambiguo, devuelve el contenido intacto.
pub fn remove_legacy_review_log_block(content: &str) -> String {
    let (bom, body) = split_bom(content);
    let lines = split_lines_preserving_eol(body);

    let mut open_indexes = Vec::new();
    for (index, line) in lines.iter().enumerate() {
        if is_marker_line(line, LEGACY_REVIEW_LOG_OPEN) {
            open_indexes.push(index);
        }
    }
    if open_indexes.is_empty() || open_indexes.len() > 1 {
        return content.to_string();
    }
    let start = open_indexes[0];

    let mut close_indexes = Vec::new();
    for (index, line) in lines.iter().enumerate().skip(start + 1) {
        if is_marker_line(line, LEGACY_REVIEW_LOG_CLOSE) {
            close_indexes.push(index);
        }
    }
    if close_indexes.len() != 1 {
        return content.to_string();
    }
    let end = close_indexes[0];

    let mut next: Vec<PreservedLine> = Vec::new();
    next.extend(lines.iter().take(start).cloned());
    next.extend(lines.iter().skip(end + 1).cloned());

    // Una línea en blanco adyacente como máximo.
    if start > 0 && !next.is_empty() && is_blank_line(&next[start - 1]) {
        next.remove(start - 1);
    }
    if start < next.len() && is_blank_line(&next[start]) {
        next.remove(start);
    }

    format!("{}{}", bom, join_lines(&next))
}

fn should_skip_note(relative_path: &str) -> bool {
    let lower = relative_path.to_ascii_lowercase();
    lower.starts_with(".sinnotas/")
        || lower.starts_with(".git/")
        || lower.contains(".sinnotas-tmp")
        || lower.contains("\0")
        || lower.split(['/', '\\']).any(|part| part == "..")
}

/// Rutas que la purga elimina de `.sinnotas/progress/`. Extraídas para poder
/// verificar sin `AppHandle` que nunca alcanzan las stats mensuales vigentes.
/// `LEGACY_REVIEWS_SHARD_DIR` NO se incluye: hoy es el padre de los `.txt`
/// mensuales nuevos (`reviews/AAAA/MM.txt`) y borrarlo como directorio se
/// llevaría por delante las estadísticas vigentes.
fn legacy_purge_deletion_paths() -> &'static [&'static str] {
    &[
        LEGACY_REVIEWS_JSON_PATH,
        LEGACY_REVIEWS_ORPHANS_PATH,
        LEGACY_REVIEW_LOG_BACKUP_PATH,
        LEGACY_REVIEWS_INDEX_BIN_PATH,
    ]
}

async fn delete_legacy_progress_files(storage: &dyn VaultStorage) -> Result<Vec<String>, String> {
    let mut deleted_files = Vec::new();
    for path in legacy_purge_deletion_paths() {
        if storage.delete_progress_path(path).await? {
            deleted_files.push((*path).to_string());
        }
    }
    Ok(deleted_files)
}

pub async fn purge(
    app: AppHandle,
    storage: Arc<dyn VaultStorage>,
) -> Result<LegacyReviewPurgeResult, String> {
    reset_cancellation();

    let mut notes = storage.list_notes().await?;
    notes.retain(|note| !should_skip_note(&note.relative_path));
    notes.sort_by(|a, b| a.relative_path.cmp(&b.relative_path));

    let total = notes.len();
    let mut processed = 0usize;
    let mut changed_notes = 0usize;
    let mut removed_blocks = 0usize;
    let mut batches = 0usize;
    let mut cancelled = false;

    for chunk in notes.chunks(BATCH_SIZE) {
        if is_cancelled() {
            cancelled = true;
            break;
        }
        batches += 1;
        for note in chunk {
            if is_cancelled() {
                cancelled = true;
                break;
            }
            let relative = &note.relative_path;
            let original = storage.read_note(relative).await?;
            let cleaned = remove_legacy_review_log_block(&original);
            if cleaned != original {
                // Conserva BOM/CRLF/frontmatter; escribe atómicamente si es posible.
                storage.write_note(relative, &cleaned).await?;
                changed_notes += 1;
                removed_blocks += 1;
            }
            processed += 1;
        }
        let progress = LegacyReviewPurgeProgress {
            total,
            processed,
            changed_notes,
            removed_blocks,
            batch: batches,
            batch_size: BATCH_SIZE,
            cancelled,
        };
        let _ = app.emit(PROGRESS_EVENT, &progress);
        if cancelled {
            break;
        }
    }

    let deleted_files = if cancelled {
        Vec::new()
    } else {
        delete_legacy_progress_files(storage.as_ref()).await?
    };

    Ok(LegacyReviewPurgeResult {
        total_notes: total,
        processed_notes: processed,
        changed_notes,
        removed_blocks,
        batches,
        cancelled,
        deleted_files,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn removes_only_legacy_review_log_block_and_preserves_rest() {
        let content = "Pregunta #card\ncard-s:: 2.5\n<!-- SINNOTAS-REVIEW-LOG:v1\n{\"id\":\"x\"}\n-->\nRespuesta";
        let out = remove_legacy_review_log_block(content);
        assert!(!out.contains("SINNOTAS-REVIEW-LOG"));
        assert!(out.contains("card-s:: 2.5"));
        assert!(out.contains("Respuesta"));
    }

    #[test]
    fn preserves_bom_crlf_frontmatter_and_fsrs_properties() {
        let content = "\u{FEFF}---\r\nid: x\r\n---\r\nPregunta #card\r\ndue-date:: 2026-12-04\r\n<!-- SINNOTAS-REVIEW-LOG:v1\r\n{\"id\":\"x\"}\r\n-->\r\ncard-s:: 2.5\r\nRespuesta";
        let out = remove_legacy_review_log_block(content);
        assert!(out.starts_with('\u{FEFF}'));
        assert!(out.contains("\r\n"));
        assert!(!out.contains("\n\n"));
        assert!(out.contains("---\r\nid: x\r\n---"));
        assert!(out.contains("due-date:: 2026-12-04"));
        assert!(out.contains("card-s:: 2.5"));
        assert!(!out.contains("SINNOTAS-REVIEW-LOG"));
    }

    #[test]
    fn idempotent_and_no_touch_without_block() {
        let without = "Pregunta #card\ncard-s:: 2.5\nRespuesta";
        assert_eq!(remove_legacy_review_log_block(without), without);

        let with = "Pregunta #card\n<!-- SINNOTAS-REVIEW-LOG:v1\n{}\n-->\nRespuesta";
        let once = remove_legacy_review_log_block(with);
        assert_eq!(remove_legacy_review_log_block(&once), once);
    }

    #[test]
    fn batch_size_is_at_most_40() {
        const { assert!(BATCH_SIZE <= 40) }
    }

    #[test]
    fn cancellation_flag_can_be_set_and_reset() {
        reset_cancellation();
        assert!(!is_cancelled());
        CANCELLED.store(true, Ordering::SeqCst);
        assert!(is_cancelled());
        reset_cancellation();
        assert!(!is_cancelled());
    }

    #[test]
    fn legacy_progress_paths_are_validated() {
        assert!(LEGACY_REVIEWS_SHARD_DIR.ends_with("reviews"));
        assert!(LEGACY_REVIEWS_JSON_PATH.ends_with("reviews.json"));
        assert!(LEGACY_REVIEWS_ORPHANS_PATH.ends_with("reviews-orphans.json"));
        assert!(LEGACY_REVIEW_LOG_BACKUP_PATH.ends_with("review-log-backup.json"));
        assert!(LEGACY_REVIEWS_INDEX_BIN_PATH.ends_with("reviews-index.bin"));
    }

    #[tokio::test]
    async fn purge_deletion_list_preserves_current_monthly_review_stats() {
        use std::fs;
        use std::time::{SystemTime, UNIX_EPOCH};

        use crate::FsStorage;

        let unique = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!(
            "sinnotas-legacy-purge-test-{}-{unique}",
            std::process::id()
        ));
        let monthly_dir = root.join(".sinnotas/progress/reviews/2026");
        fs::create_dir_all(&monthly_dir).unwrap();
        let monthly = monthly_dir.join("12.txt");
        fs::write(&monthly, b"SINNOTAS-REVIEW-STATS:v1\n").unwrap();

        let progress_dir = root.join(".sinnotas/progress");
        let legacy_files = [
            "reviews.json",
            "reviews-orphans.json",
            "review-log-backup.json",
            "reviews-index.bin",
        ];
        for name in legacy_files {
            fs::write(progress_dir.join(name), b"legacy").unwrap();
        }

        let storage = FsStorage::new(root.clone(), "fs".to_string(), "Demo".to_string());
        delete_legacy_progress_files(&storage).await.unwrap();

        for name in legacy_files {
            assert!(
                !progress_dir.join(name).exists(),
                "legacy {name} debe borrarse"
            );
        }
        assert!(
            monthly.exists(),
            "progress/reviews/2026/12.txt no debe borrarse con la purga legacy"
        );
        let _ = fs::remove_dir_all(&root);
    }
}
