//! Ring global de deshacer/rehacer — `.sinnotas/progress/review-ring.txt`.
//!
//! Máximo 10 eventos y 1 MB. Misma semántica que `src/editor/review-ring.ts`:
//! dedupe por `id`/`updatedAt`, snapshots opacos y prefijo `R3`.

use crate::escaped_fields::{escape_field, split_escaped_fields, unescape_field};
use std::collections::BTreeMap;

pub const RELATIVE_PATH: &str = ".sinnotas/progress/review-ring.txt";
pub const HEADER: &str = "SINNOTAS-REVIEW-RING:v1";
pub const PREFIX: &str = "R3";
pub const LIMIT: usize = 10;
pub const MAX_BYTES: usize = 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RingState {
    Applied,
    Undone,
}

impl RingState {
    fn as_str(self) -> &'static str {
        match self {
            Self::Applied => "applied",
            Self::Undone => "undone",
        }
    }

    fn parse(value: &str) -> Option<Self> {
        match value {
            "applied" => Some(Self::Applied),
            "undone" => Some(Self::Undone),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RingEvent {
    pub id: String,
    pub updated_at: String,
    pub at: String,
    pub date: String,
    pub device_id: String,
    pub page_id: String,
    pub block_id: String,
    pub card_id: String,
    pub rating: u8,
    pub fingerprint: String,
    pub before: String,
    pub after: String,
    pub state: RingState,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ReviewRing {
    pub events: Vec<RingEvent>,
}

fn valid_date(value: &str) -> bool {
    let bytes = value.as_bytes();
    bytes.len() == 10
        && bytes[4] == b'-'
        && bytes[7] == b'-'
        && bytes
            .iter()
            .enumerate()
            .all(|(index, byte)| index == 4 || index == 7 || byte.is_ascii_digit())
}

fn valid_iso_like(value: &str) -> bool {
    let bytes = value.as_bytes();
    if bytes.len() < 19 || bytes[4] != b'-' || bytes[7] != b'-' || bytes[10] != b'T' {
        return false;
    }
    valid_date(&value[..10])
        && bytes[11].is_ascii_digit()
        && bytes[12].is_ascii_digit()
        && bytes[13] == b':'
        && bytes[14].is_ascii_digit()
        && bytes[15].is_ascii_digit()
        && bytes[16] == b':'
        && bytes[17].is_ascii_digit()
        && bytes[18].is_ascii_digit()
}

fn valid_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 256
        && !value.chars().any(|character| character.is_control())
}

/// Fecha o instante ISO: solo dígitos, separadores de fecha/hora y zona.
fn valid_timestamp(value: &str) -> bool {
    let Some(date) = value.get(..10) else {
        return false;
    };
    valid_date(date)
        && value[10..].chars().all(|character| {
            character.is_ascii_digit()
                || matches!(character, 'T' | ' ' | ':' | '.' | 'Z' | '+' | '-')
        })
}

fn parse_rating(value: &str) -> Option<u8> {
    match value {
        "1" => Some(1),
        "2" => Some(2),
        "3" => Some(3),
        "4" => Some(4),
        _ => None,
    }
}

fn valid_number(value: &str) -> bool {
    value
        .parse::<f64>()
        .map(|number| number.is_finite())
        .unwrap_or(false)
}

/// Valida el snapshot compacto del ring con las mismas claves que TS.
fn valid_snapshot(raw: &str) -> bool {
    if raw.is_empty() {
        return true;
    }
    for part in split_escaped_fields(raw, ';') {
        if part.is_empty() {
            continue;
        }
        let Some((key, value)) = part.split_once('=') else {
            return false;
        };
        if key.is_empty() {
            return false;
        }
        let value = unescape_field(value);
        match key {
            "card-s" | "card-d" | "card-s-fast" | "card-reps" | "card-lapses" | "interval-days"
            | "ease-factor" | "card-learn-step" => {
                if !valid_number(&value) {
                    return false;
                }
            }
            "last-reviewed" | "due-date" => {
                if !valid_timestamp(&value) {
                    return false;
                }
            }
            "card-state" => {
                let Ok(state) = value.parse::<i64>() else {
                    return false;
                };
                if !(0..=3).contains(&state) {
                    return false;
                }
            }
            // Campo desconocido: se ignora para permitir metadatos futuros.
            _ => {}
        }
    }
    true
}

fn parse_event(line: &str) -> Option<RingEvent> {
    let fields: Vec<String> = split_escaped_fields(line, '|')
        .into_iter()
        .map(|field| unescape_field(&field))
        .collect();
    if fields.len() != 14 || fields[0] != PREFIX {
        return None;
    }
    let id = &fields[1];
    let updated_at = &fields[2];
    let at = &fields[3];
    let date = &fields[4];
    let device_id = &fields[5];
    let page_id = &fields[6];
    let block_id = &fields[7];
    let card_id = &fields[8];
    if !valid_id(id)
        || !valid_id(updated_at)
        || !valid_id(at)
        || !valid_id(device_id)
        || !valid_id(page_id)
        || !valid_id(block_id)
        || !valid_id(card_id)
    {
        return None;
    }
    if !valid_iso_like(updated_at) || !valid_iso_like(at) || !valid_date(date) {
        return None;
    }
    let rating = parse_rating(&fields[9])?;
    let fingerprint = fields[10].clone();
    if fingerprint.len() > 256 {
        return None;
    }
    if !valid_snapshot(&fields[11]) || !valid_snapshot(&fields[12]) {
        return None;
    }
    let state = RingState::parse(&fields[13])?;
    Some(RingEvent {
        id: id.clone(),
        updated_at: updated_at.clone(),
        at: at.clone(),
        date: date.clone(),
        device_id: device_id.clone(),
        page_id: page_id.clone(),
        block_id: block_id.clone(),
        card_id: card_id.clone(),
        rating,
        fingerprint,
        before: fields[11].clone(),
        after: fields[12].clone(),
        state,
    })
}

/// Parsea sin lanzar; una línea inválida invalida el archivo completo.
pub fn parse(raw: &str) -> Result<ReviewRing, String> {
    if raw.trim().is_empty() {
        return Ok(ReviewRing::default());
    }
    if raw.len() > MAX_BYTES {
        return Err("El ring de repasos supera 1 MB.".to_string());
    }
    let body = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let lines: Vec<&str> = body.lines().collect();
    let Some((header, rest)) = lines.split_first() else {
        return Ok(ReviewRing::default());
    };
    if header.trim() != HEADER {
        return Err("Falta la cabecera SINNOTAS-REVIEW-RING:v1.".to_string());
    }
    let mut events = Vec::new();
    for line in rest {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Some(event) = parse_event(line) else {
            return Err(format!(
                "Línea de ring inválida: {}",
                &line[..line.len().min(120)]
            ));
        };
        events.push(event);
    }
    if events.len() > LIMIT {
        return Err(format!(
            "El ring tiene {} repasos; el máximo es {LIMIT}.",
            events.len()
        ));
    }
    Ok(normalize(events))
}

fn event_key(event: &RingEvent) -> String {
    format!("{}|{}|{}", event.fingerprint, event.before, event.after)
}

fn is_newer(candidate: &RingEvent, existing: &RingEvent) -> bool {
    if candidate.updated_at != existing.updated_at {
        return candidate.updated_at > existing.updated_at;
    }
    if candidate.at != existing.at {
        return candidate.at > existing.at;
    }
    if candidate.state != existing.state {
        return matches!(candidate.state, RingState::Undone);
    }
    event_key(candidate) > event_key(existing)
}

fn normalize(events: Vec<RingEvent>) -> ReviewRing {
    let mut by_id: BTreeMap<String, RingEvent> = BTreeMap::new();
    for event in events {
        match by_id.get(&event.id) {
            Some(existing) if !is_newer(&event, existing) => {}
            _ => {
                by_id.insert(event.id.clone(), event);
            }
        }
    }
    let mut events: Vec<RingEvent> = by_id.into_values().collect();
    events.sort_by(|left, right| {
        left.updated_at
            .cmp(&right.updated_at)
            .then_with(|| left.at.cmp(&right.at))
            .then_with(|| left.id.cmp(&right.id))
    });
    if events.len() > LIMIT {
        events.drain(0..events.len() - LIMIT);
    }
    ReviewRing { events }
}

pub fn serialize(ring: &ReviewRing) -> Result<String, String> {
    let normalized = normalize(ring.events.clone());
    let mut output = String::from(HEADER);
    output.push('\n');
    for event in &normalized.events {
        let fields = [
            PREFIX.to_string(),
            escape_field(&event.id),
            escape_field(&event.updated_at),
            escape_field(&event.at),
            escape_field(&event.date),
            escape_field(&event.device_id),
            escape_field(&event.page_id),
            escape_field(&event.block_id),
            escape_field(&event.card_id),
            event.rating.to_string(),
            escape_field(&event.fingerprint),
            escape_field(&event.before),
            escape_field(&event.after),
            event.state.as_str().to_string(),
        ];
        output.push_str(&fields.join("|"));
        output.push('\n');
    }
    if output.len() > MAX_BYTES {
        return Err("El ring de repasos supera 1 MB.".to_string());
    }
    Ok(output)
}

pub fn merge(existing: &ReviewRing, incoming: &ReviewRing) -> ReviewRing {
    let mut events = existing.events.clone();
    events.extend(incoming.events.iter().cloned());
    normalize(events)
}

pub fn filter_scope(ring: &ReviewRing, scope: &str, year: i32) -> Result<ReviewRing, String> {
    if !matches!(scope, "all" | "previous" | "current") {
        return Err("Ámbito de borrado inválido.".to_string());
    }
    if scope == "all" {
        return Ok(ReviewRing::default());
    }
    let prefix = format!("{year:04}");
    let events = ring
        .events
        .iter()
        .filter(|event| {
            if scope == "previous" {
                event.at.as_str() >= prefix.as_str()
            } else {
                !event.at.starts_with(&prefix)
            }
        })
        .cloned()
        .collect();
    Ok(ReviewRing { events })
}

pub fn purge_cards(ring: &ReviewRing, card_ids: &[String]) -> ReviewRing {
    let ids: std::collections::HashSet<&str> = card_ids.iter().map(String::as_str).collect();
    ReviewRing {
        events: ring
            .events
            .iter()
            .filter(|event| !ids.contains(event.card_id.as_str()))
            .cloned()
            .collect(),
    }
}

pub fn merge_text(existing: Option<&str>, incoming: &str) -> Result<String, String> {
    let incoming = parse(incoming)?;
    let merged = match existing {
        Some(raw) if !raw.trim().is_empty() => merge(&parse(raw)?, &incoming),
        _ => incoming,
    };
    serialize(&merged)
}

#[cfg(test)]
mod tests {
    use super::{
        filter_scope, merge, merge_text, parse, purge_cards, serialize, RingEvent, RingState, LIMIT,
    };

    const FIXTURE: &str = include_str!("../../src/editor/__fixtures__/review-ring.txt");

    fn event(id: &str, updated_at: &str) -> RingEvent {
        RingEvent {
            id: id.to_string(),
            updated_at: updated_at.to_string(),
            at: updated_at.to_string(),
            date: "2026-12-03".to_string(),
            device_id: "dev-a".to_string(),
            page_id: "p-1".to_string(),
            block_id: "b-1".to_string(),
            card_id: "card-a".to_string(),
            rating: 3,
            fingerprint: String::new(),
            before: String::new(),
            after: "card-s=1".to_string(),
            state: RingState::Applied,
        }
    }

    #[test]
    fn parses_shared_fixture() {
        let ring = parse(FIXTURE).expect("fixture válido");
        assert_eq!(ring.events.len(), 2);
        assert_eq!(ring.events[0].id, "fixture-1");
    }

    #[test]
    fn merge_dedupes_and_takes_newer() {
        let older = event("same", "2026-12-03T10:00:00.000Z");
        let newer = RingEvent {
            state: RingState::Undone,
            ..event("same", "2026-12-03T10:05:00.000Z")
        };
        let merged = merge(
            &super::ReviewRing {
                events: vec![older],
            },
            &super::ReviewRing {
                events: vec![newer.clone()],
            },
        );
        assert_eq!(merged.events, vec![newer]);
    }

    #[test]
    fn keeps_only_the_newest_10() {
        let events: Vec<RingEvent> = (0..LIMIT + 1)
            .map(|index| {
                event(
                    &format!("r-{index}"),
                    &format!("2026-12-03T10:{:02}:00.000Z", index % 60),
                )
            })
            .collect();
        let normalized = super::normalize(events);
        assert_eq!(normalized.events.len(), LIMIT);
        assert!(!normalized.events.iter().any(|entry| entry.id == "r-0"));
    }

    #[test]
    fn purges_by_card_and_filters_scope() {
        let ring = super::ReviewRing {
            events: vec![
                event("r1", "2024-12-31T10:00:00.000Z"),
                event("r2", "2026-01-01T10:00:00.000Z"),
            ],
        };
        assert_eq!(purge_cards(&ring, &["card-a".to_string()]).events.len(), 0);
        assert_eq!(
            filter_scope(&ring, "current", 2026)
                .expect("filtra")
                .events
                .len(),
            1
        );
        assert_eq!(
            filter_scope(&ring, "previous", 2026)
                .expect("filtra")
                .events
                .len(),
            1
        );
        assert!(filter_scope(&ring, "otro", 2026).is_err());
    }

    #[test]
    fn rejects_invalid_lines_and_preserves_corrupt_existing() {
        assert!(parse("SINNOTAS-REVIEW-RING:v1\nR3|solo-esto\n").is_err());
        let valid = serialize(&super::ReviewRing {
            events: vec![event("r1", "2026-12-03T10:00:00.000Z")],
        })
        .expect("serializa");
        assert!(merge_text(Some("basura"), &valid).is_err());
    }

    #[test]
    fn rejects_control_characters_and_injected_timestamps() {
        let mut with_due = event("r1", "2026-12-03T10:00:00.000Z");
        with_due.after = "due-date=2026-12-03T10:00:00.000Z".to_string();
        let valid = serialize(&super::ReviewRing {
            events: vec![with_due],
        })
        .expect("serializa");
        assert!(parse(&valid.replace("|r1|", "|r1\u{0}|")).is_err());
        assert!(parse(&valid.replace("due-date\\=2026", "due-date\\=javascript:")).is_err());
    }
}
