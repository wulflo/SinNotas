//! Estadísticas anónimas de enfoque — `.sinnotas/progress/focus-stats.txt`.
//!
//! Misma semántica que `src/editor/pomodoro-stats.ts`: una línea por fecha y
//! dispositivo con segundos, sesiones completadas y 24 bins horarios. No hay
//! identidad de tarjeta ni de nota.

use std::collections::BTreeMap;

pub const RELATIVE_PATH: &str = ".sinnotas/progress/focus-stats.txt";
pub const HEADER: &str = "SINNOTAS-FOCUS-STATS:v1";
pub const MAX_BYTES: usize = 5 * 1024 * 1024;
pub const MAX_LINES: usize = 50_000;
pub const HOURS: usize = 24;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DayStats {
    pub date: String,
    pub device_id: String,
    pub focus_seconds: u64,
    pub completed_sessions: u64,
    pub hours: Vec<u64>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct FocusStats {
    pub days: Vec<DayStats>,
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

fn valid_device(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && !value
            .chars()
            .any(|character| character.is_whitespace() || character == '|')
}

fn parse_count(value: &str) -> Option<u64> {
    if value.is_empty() || !value.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    value.parse().ok()
}

fn empty_hours() -> Vec<u64> {
    vec![0; HOURS]
}

fn recompute_totals(day: &mut DayStats) {
    day.focus_seconds = day.hours.iter().sum();
}

fn parse_day(line: &str) -> Option<DayStats> {
    let parts: Vec<&str> = line.split('|').collect();
    if parts.len() != 5 {
        return None;
    }
    let date = parts[0];
    let device_id = parts[1];
    if !valid_date(date) || !valid_device(device_id) {
        return None;
    }
    let focus_seconds = parse_count(parts[2])?;
    let completed_sessions = parse_count(parts[3])?;
    let bins: Vec<&str> = parts[4].split(',').collect();
    if bins.len() != HOURS {
        return None;
    }
    let mut hours = Vec::with_capacity(HOURS);
    for (index, bin) in bins.iter().enumerate() {
        let fields: Vec<&str> = bin.split('/').collect();
        if fields.len() != 2 {
            return None;
        }
        let hour = parse_count(fields[0])?;
        let seconds = parse_count(fields[1])?;
        if hour as usize != index {
            return None;
        }
        hours.push(seconds);
    }
    let mut day = DayStats {
        date: date.to_string(),
        device_id: device_id.to_string(),
        focus_seconds,
        completed_sessions,
        hours,
    };
    if day.hours.iter().sum::<u64>() != day.focus_seconds {
        return None;
    }
    recompute_totals(&mut day);
    Some(day)
}

/// Parsea sin lanzar; un archivo corrupto devuelve error y no se reescribe.
pub fn parse(raw: &str) -> Result<FocusStats, String> {
    if raw.trim().is_empty() {
        return Ok(FocusStats::default());
    }
    if raw.len() > MAX_BYTES {
        return Err("El archivo de enfoque supera 5 MB.".to_string());
    }
    let body = raw.strip_prefix('\u{feff}').unwrap_or(raw);
    let lines: Vec<&str> = body.lines().collect();
    if lines.len() > MAX_LINES + 1 {
        return Err("El archivo de enfoque supera 50.000 líneas.".to_string());
    }
    let Some((header, rest)) = lines.split_first() else {
        return Ok(FocusStats::default());
    };
    if header.trim() != HEADER {
        return Err("Falta la cabecera SINNOTAS-FOCUS-STATS:v1.".to_string());
    }
    let mut days = Vec::new();
    for line in rest {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let Some(day) = parse_day(line) else {
            return Err(format!(
                "Línea de enfoque inválida: {}",
                &line[..line.len().min(120)]
            ));
        };
        days.push(day);
    }
    days.sort_by(|left, right| {
        left.date
            .cmp(&right.date)
            .then_with(|| left.device_id.cmp(&right.device_id))
    });
    Ok(FocusStats { days })
}

pub fn serialize(stats: &FocusStats) -> Result<String, String> {
    let mut days = stats.days.clone();
    for day in &mut days {
        recompute_totals(day);
    }
    days.sort_by(|left, right| {
        left.date
            .cmp(&right.date)
            .then_with(|| left.device_id.cmp(&right.device_id))
    });
    let mut output = String::from(HEADER);
    output.push('\n');
    for day in &days {
        let bins = day
            .hours
            .iter()
            .enumerate()
            .map(|(hour, seconds)| format!("{hour}/{seconds}"))
            .collect::<Vec<_>>()
            .join(",");
        output.push_str(&format!(
            "{}|{}|{}|{}|{}\n",
            day.date, day.device_id, day.focus_seconds, day.completed_sessions, bins
        ));
    }
    if output.len() > MAX_BYTES {
        return Err("Las estadísticas de enfoque superan 5 MB.".to_string());
    }
    Ok(output)
}

/// Merge por máximo por dispositivo/fecha/hora; idempotente.
pub fn merge(existing: &FocusStats, incoming: &FocusStats) -> FocusStats {
    let mut by_key: BTreeMap<(String, String), DayStats> = BTreeMap::new();
    for day in existing.days.iter().chain(incoming.days.iter()) {
        let key = (day.date.clone(), day.device_id.clone());
        match by_key.get_mut(&key) {
            None => {
                by_key.insert(key, day.clone());
            }
            Some(current) => {
                for hour in 0..HOURS {
                    current.hours[hour] = current.hours[hour].max(day.hours[hour]);
                }
                current.completed_sessions = current.completed_sessions.max(day.completed_sessions);
                recompute_totals(current);
            }
        }
    }
    FocusStats {
        days: by_key.into_values().collect(),
    }
}

/// Devuelve los días que SOBREVIVEN al borrado por ámbito.
pub fn filter_scope(stats: &FocusStats, scope: &str, year: i32) -> Result<FocusStats, String> {
    if !matches!(scope, "all" | "previous" | "current") {
        return Err("Ámbito de borrado inválido.".to_string());
    }
    if scope == "all" {
        return Ok(FocusStats::default());
    }
    let prefix = format!("{year:04}-");
    let days = stats
        .days
        .iter()
        .filter(|day| {
            if scope == "previous" {
                day.date.as_str() >= prefix.as_str()
            } else {
                !day.date.starts_with(&prefix)
            }
        })
        .cloned()
        .collect();
    Ok(FocusStats { days })
}

/// Suma segundos a una hora y, opcionalmente, una sesión completada.
pub fn increment(
    stats: &FocusStats,
    date: &str,
    device_id: &str,
    hour: usize,
    seconds: u64,
    completed_session: bool,
) -> Result<FocusStats, String> {
    if !valid_date(date) {
        return Err("Fecha de enfoque inválida.".to_string());
    }
    if !valid_device(device_id) {
        return Err("Dispositivo inválido.".to_string());
    }
    if hour >= HOURS {
        return Err("Hora de enfoque inválida.".to_string());
    }
    let mut next = stats.clone();
    let mut day = match next
        .days
        .iter()
        .position(|candidate| candidate.date == date && candidate.device_id == device_id)
    {
        Some(index) => next.days.remove(index),
        None => DayStats {
            date: date.to_string(),
            device_id: device_id.to_string(),
            focus_seconds: 0,
            completed_sessions: 0,
            hours: empty_hours(),
        },
    };
    day.hours[hour] += seconds;
    if completed_session {
        day.completed_sessions += 1;
    }
    recompute_totals(&mut day);
    next.days.push(day);
    next.days.sort_by(|left, right| {
        left.date
            .cmp(&right.date)
            .then_with(|| left.device_id.cmp(&right.device_id))
    });
    Ok(next)
}

/// Lee el archivo existente, mezcla el contenido nuevo y serializa el resultado.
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
    use super::{filter_scope, merge, merge_text, parse, serialize};

    const FIXTURE: &str = include_str!("../../src/editor/__fixtures__/focus-stats.txt");

    #[test]
    fn parses_shared_fixture() {
        let stats = parse(FIXTURE).expect("fixture válido");
        assert_eq!(stats.days.len(), 1);
        assert_eq!(stats.days[0].device_id, "dev-fixture-a");
        assert_eq!(stats.days[0].focus_seconds, 5400);
        assert_eq!(stats.days[0].hours[8], 600);
        assert_eq!(stats.days[0].hours[9], 4800);
    }

    #[test]
    fn merge_is_idempotent_and_takes_max_per_hour() {
        let stats = parse(FIXTURE).expect("fixture válido");
        let once = serialize(&merge(&stats, &stats)).expect("serializa");
        assert_eq!(once, serialize(&stats).expect("serializa"));

        let mut higher = stats.clone();
        higher.days[0].hours[9] = 6000;
        let merged = merge(&stats, &higher);
        assert_eq!(merged.days[0].hours[9], 6000);
    }

    #[test]
    fn filter_scope_keeps_survivors() {
        let stats = parse(FIXTURE).expect("fixture válido");
        assert_eq!(
            filter_scope(&stats, "all", 2026)
                .expect("filtra")
                .days
                .len(),
            0
        );
        assert_eq!(
            filter_scope(&stats, "current", 2026)
                .expect("filtra")
                .days
                .len(),
            0
        );
        assert_eq!(
            filter_scope(&stats, "previous", 2026)
                .expect("filtra")
                .days
                .len(),
            1
        );
        assert!(filter_scope(&stats, "otro", 2026).is_err());
    }

    #[test]
    fn rejects_corrupt_totals() {
        let corrupt = "SINNOTAS-FOCUS-STATS:v1\n2026-12-03|dev-a|900|0|0/0,1/0,2/0,3/0,4/0,5/0,6/0,7/0,8/600,9/0,10/0,11/0,12/0,13/0,14/0,15/0,16/0,17/0,18/0,19/0,20/0,21/0,22/0,23/0\n";
        assert!(parse(corrupt).is_err());
    }

    #[test]
    fn merge_text_preserves_existing_and_rejects_corrupt_existing() {
        let incoming = parse(FIXTURE).expect("fixture válido");
        let text = serialize(&incoming).expect("serializa");
        assert_eq!(merge_text(None, &text).expect("merge"), text);
        assert!(merge_text(Some("basura"), &text).is_err());
    }
}
