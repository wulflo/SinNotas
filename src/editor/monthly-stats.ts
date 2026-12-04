/**
 * Helper puro para filtrar días de estadísticas por mes `YYYY-MM`.
 *
 * Sin `fs`, sin `require`, sin Tauri: la lectura/escritura mensual vive en Rust
 * (`load_*_stats_monthly`, `read/write_*_stats`) y en los stores web.
 */

/** Filtra días de un mes `YYYY-MM`. */
export function filterDaysByMonth<T extends { date: string }>(days: readonly T[], yearMonth: string): T[] {
  return days.filter((day) => day.date.startsWith(yearMonth));
}
