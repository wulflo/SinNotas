//! Estado compartido del Pomodoro — `.sinnotas/progress/pomodoro-state.txt`.
//!
//! Misma semántica que `src/editor/pomodoro-state.ts`: una sola línea, último
//! escritor gana y heartbeat. El backend solo valida, mezcla y escribe; la
//! normalización de heartbeats viejos a `idle` la hace el frontend con reloj
//! local.

pub const RELATIVE_PATH: &str = ".sinnotas/progress/pomodoro-state.txt";
pub const HEADER: &str = "SINNOTAS-POMODORO-STATE:v1";
pub const MAX_BYTES: usize = 64 * 1024;
pub const FIELD_COUNT: usize = 10;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PomodoroState {
    pub updated_at: String,
    pub device_id: String,
    pub owner_device_id: String,
    pub phase: String,
    pub status: String,
    pub started_at: String,
    pub duration_seconds: u64,
    pub remaining_seconds: u64,
    pub session_index: u64,
    pub heartbeat_at: String,
}

fn empty_state() -> PomodoroState {
    PomodoroState {
        updated_at: "1970-01-01T00:00:00.000Z".to_string(),
        device_id: String::new(),
        owner_device_id: String::new(),
        phase: "focus".to_string(),
        status: "idle".to_string(),
        started_at: String::new(),
        duration_seconds: 25 * 60,
        remaining_seconds: 25 * 60,
        session_index: 0,
        heartbeat_at: "1970-01-01T00:00:00.000Z".to_string(),
    }
}

fn valid_device(value: &str) -> bool {
    value.len() <= 128
        && !value
            .chars()
            .any(|character| character.is_whitespace() || character == '|')
}

fn valid_iso(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() < 19 || bytes[4] != b'-' || bytes[7] != b'-' || bytes[10] != b'T' {
        return false;
    }
    let date = &value[..10];
    let date_bytes = date.as_bytes();
    date_bytes.len() == 10
        && date_bytes[4] == b'-'
        && date_bytes[7] == b'-'
        && date_bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
        && bytes[11].is_ascii_digit()
        && bytes[12].is_ascii_digit()
        && bytes[13] == b':'
        && bytes[14].is_ascii_digit()
        && bytes[15].is_ascii_digit()
        && bytes[16] == b':'
        && bytes[17].is_ascii_digit()
        && bytes[18].is_ascii_digit()
}

fn parse_count(value: &str) -> Option<u64> {
    if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    value.parse().ok()
}

fn parse_state_line(line: &str) -> Option<PomodoroState> {
    let fields: Vec<&str> = line.split('|').collect();
    if fields.len() != FIELD_COUNT {
        return None;
    }
    let updated_at = fields[0];
    let device_id = fields[1];
    let owner_device_id = fields[2];
    let phase = fields[3];
    let status = fields[4];
    let started_at = fields[5];
    let duration_seconds = parse_count(fields[6])?;
    let remaining_seconds = parse_count(fields[7])?;
    let session_index = parse_count(fields[8])?;
    let heartbeat_at = fields[9];
    if !valid_iso(updated_at) || !valid_iso(heartbeat_at) {
        return None;
    }
    if !valid_device(device_id) || !valid_device(owner_device_id) {
        return None;
    }
    if !matches!(phase, "focus" | "short-break" | "long-break") {
        return None;
    }
    if !matches!(status, "idle" | "running" | "paused") {
        return None;
    }
    if duration_seconds == 0 || remaining_seconds > duration_seconds {
        return None;
    }
    if status != "idle" && !valid_iso(started_at) {
        return None;
    }
    if status == "idle" && !started_at.is_empty() && !valid_iso(started_at) {
        return None;
    }
    Some(PomodoroState {
        updated_at: updated_at.to_string(),
        device_id: device_id.to_string(),
        owner_device_id: owner_device_id.to_string(),
        phase: phase.to_string(),
        status: status.to_string(),
        started_at: started_at.to_string(),
        duration_seconds,
        remaining_seconds,
        session_index,
        heartbeat_at: heartbeat_at.to_string(),
    })
}

/// Parsea sin lanzar; un archivo corrupto devuelve error y no se reescribe.
pub fn parse(raw: &str) -> Result<PomodoroState, String> {
    if raw.trim().is_empty() {
        return Ok(empty_state());
    }
    if raw.len() > MAX_BYTES {
        return Err("El estado del Pomodoro supera 64 KB.".to_string());
    }
    let body = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let lines: Vec<&str> = body
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    let Some((header, rest)) = lines.split_first() else {
        return Ok(empty_state());
    };
    if header.trim() != HEADER {
        return Err("Falta la cabecera SINNOTAS-POMODORO-STATE:v1.".to_string());
    }
    if rest.is_empty() {
        return Ok(empty_state());
    }
    if rest.len() != 1 {
        return Err("El estado del Pomodoro debe tener una sola línea.".to_string());
    }
    parse_state_line(rest[0].trim())
        .ok_or_else(|| "Línea de estado del Pomodoro inválida.".to_string())
}

pub fn serialize(state: &PomodoroState) -> Result<String, String> {
    let duration = state.duration_seconds.to_string();
    let remaining = state.remaining_seconds.to_string();
    let session = state.session_index.to_string();
    let line = [
        state.updated_at.as_str(),
        state.device_id.as_str(),
        state.owner_device_id.as_str(),
        state.phase.as_str(),
        state.status.as_str(),
        state.started_at.as_str(),
        duration.as_str(),
        remaining.as_str(),
        session.as_str(),
        state.heartbeat_at.as_str(),
    ]
    .join("|");
    let output = format!("{HEADER}\n{line}\n");
    if output.len() > MAX_BYTES {
        return Err("El estado del Pomodoro supera 64 KB.".to_string());
    }
    Ok(output)
}

/// Último escritor gana; en empate, el heartbeat más reciente. Los ISO
/// canónicos se comparan lexicográficamente.
pub fn merge(left: PomodoroState, right: PomodoroState) -> PomodoroState {
    if right.updated_at > left.updated_at {
        return right;
    }
    if right.updated_at < left.updated_at {
        return left;
    }
    if right.heartbeat_at >= left.heartbeat_at {
        right
    } else {
        left
    }
}

/// Lee el estado existente, mezcla el nuevo y serializa el resultado.
pub fn merge_text(existing: Option<&str>, incoming: &str) -> Result<String, String> {
    let incoming = parse(incoming)?;
    let merged = match existing {
        Some(raw) if !raw.trim().is_empty() => merge(parse(raw)?, incoming),
        _ => incoming,
    };
    serialize(&merged)
}

#[cfg(test)]
mod tests {
    use super::{merge, merge_text, parse, serialize};

    const FIXTURE: &str = include_str!("../../src/editor/__fixtures__/pomodoro-state.txt");

    #[test]
    fn parses_shared_fixture() {
        let state = parse(FIXTURE).expect("fixture válido");
        assert_eq!(state.device_id, "dev-fixture-a");
        assert_eq!(state.phase, "focus");
        assert_eq!(state.status, "running");
        assert_eq!(state.duration_seconds, 1500);
        assert_eq!(state.remaining_seconds, 1250);
    }

    #[test]
    fn round_trips_without_losing_fields() {
        let state = parse(FIXTURE).expect("fixture válido");
        let text = serialize(&state).expect("serializa");
        assert_eq!(parse(&text).expect("parsea"), state);
    }

    #[test]
    fn merge_prefers_newer_updated_at_then_heartbeat() {
        let older = parse(FIXTURE).expect("fixture válido");
        let mut newer = older.clone();
        newer.updated_at = "2026-12-03T18:10:00.000Z".to_string();
        newer.status = "paused".to_string();
        assert_eq!(merge(older.clone(), newer.clone()), newer);
        assert_eq!(merge(newer.clone(), older), newer);

        let mut same_time = newer.clone();
        same_time.heartbeat_at = "2026-12-03T18:11:00.000Z".to_string();
        same_time.remaining_seconds = 1000;
        assert_eq!(merge(newer, same_time.clone()), same_time);
    }

    #[test]
    fn merge_text_preserves_existing_and_rejects_corrupt_existing() {
        let incoming = parse(FIXTURE).expect("fixture válido");
        let text = serialize(&incoming).expect("serializa");
        assert_eq!(merge_text(None, &text).expect("merge"), text);
        assert!(merge_text(Some("basura"), &text).is_err());
    }

    #[test]
    fn rejects_invalid_fields() {
        assert!(parse("SINNOTAS-POMODORO-STATE:v1\na|b").is_err());
        let invalid = serialize(&parse(FIXTURE).expect("fixture válido"))
            .expect("serializa")
            .replace("|focus|", "|otra|");
        assert!(parse(&invalid).is_err());
    }
}
