/** Formatos compactos de tiempo compartidos por varias vistas. */

/** Duración para insignias: `45s`, `3m 20s`, `2h 5m`. */
export function formatDuration(seconds: number): string {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  if (total < 60) return `${total}s`;
  if (total < 3600) return `${Math.floor(total / 60)}m ${total % 60}s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${minutes}m`;
}

/** Tiempo restante legible: `45 min`, `3 h 20 min`, `2 d 4 h`. */
export function formatSnapshotRemaining(ms: number): string {
  const totalMinutes = Math.max(0, Math.ceil((Number.isFinite(ms) ? ms : 0) / 60_000));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const totalHours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (totalHours < 48) {
    return minutes > 0 ? `${totalHours} h ${minutes} min` : `${totalHours} h`;
  }
  const days = Math.floor(totalHours / 24);
  const restHours = totalHours % 24;
  return restHours > 0 ? `${days} d ${restHours} h` : `${days} d`;
}

/** Nombre único de imagen con marca de tiempo: `img_AAAAMMDD_HHMMSSmmm.ext`. */
export function timestampImageFileName(extension: string, now: Date = new Date()): string {
  const twoDigits = (value: number) => String(value).padStart(2, "0");
  const threeDigits = (value: number) => String(value).padStart(3, "0");
  const timestamp =
    [now.getFullYear(), twoDigits(now.getMonth() + 1), twoDigits(now.getDate())].join("") +
    "_" +
    [twoDigits(now.getHours()), twoDigits(now.getMinutes()), twoDigits(now.getSeconds())].join("") +
    threeDigits(now.getMilliseconds());
  return `img_${timestamp}.${extension}`;
}
