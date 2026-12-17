//! Rutas internas de `.sinnotas/` que quedaron en desuso tras mover datos a la
//! caché local de la app (índice de tarjetas, caché de metadatos, ring de
//! deshacer y estado del Pomodoro) o tras migrar el historial a `chronos/`.
//!
//! Se centralizan para que la limpieza de mantenimiento y la validación de
//! borrado compartan la misma lista fija: nunca se borra una ruta arbitraria
//! de la bóveda. Los `.md` no se tocan.

use crate::pomodoro_state;
use crate::pomodoro_stats;
use crate::review_ring;
use crate::review_stats;

/// Rutas fijas (archivos o directorios) que la limpieza puede retirar.
pub const OBSOLETE_PATHS: &[&str] = &[
    // Historial de revisiones antiguo (hoy en `.sinnotas/chronos/`).
    ".sinnotas/revisions",
    // Caché de metadatos antigua (hoy en el directorio de datos de la app).
    ".sinnotas/incremental",
    // Índice derivado de tarjetas antiguo (hoy en el directorio de datos).
    ".sinnotas/repetition",
    // Stats planas y estado del ring/Pomodoro migrados a la caché local.
    review_stats::RELATIVE_PATH,
    pomodoro_stats::RELATIVE_PATH,
    review_ring::RELATIVE_PATH,
    pomodoro_state::RELATIVE_PATH,
];

/// ¿Es una ruta obsoleta conocida?
pub fn is_obsolete_path(relative_path: &str) -> bool {
    OBSOLETE_PATHS.contains(&relative_path)
}
