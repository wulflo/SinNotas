/**
 * Sanguijuelas (leeches): tarjetas que fallan una y otra vez.
 *
 * El estado vive en el Markdown de la nota (`leech: true`) y el umbral es una
 * preferencia (por mazo o global del dispositivo). No hay contadores nuevos:
 * los lapsos ya están en las propiedades FSRS de la tarjeta.
 */
import type { PageData } from "../types";

export const DEFAULT_LEECH_THRESHOLD = 8;
export const LEECH_THRESHOLD_STORAGE_KEY = "sinnotas-flashcard-leech-threshold";
export const LEECH_PROPERTY = "leech";

const LEECH_LINE = /^\s*leech\s*::?\s*(.*)$/i;

export function normalizeLeechThreshold(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_LEECH_THRESHOLD;
  return Math.max(1, Math.min(99, Math.round(value)));
}

export function readLeechThreshold(): number {
  try {
    const raw = localStorage.getItem(LEECH_THRESHOLD_STORAGE_KEY);
    return normalizeLeechThreshold(raw === null ? undefined : Number(raw));
  } catch {
    return DEFAULT_LEECH_THRESHOLD;
  }
}

export function writeLeechThreshold(value: number): void {
  try {
    localStorage.setItem(LEECH_THRESHOLD_STORAGE_KEY, String(normalizeLeechThreshold(value)));
  } catch {
    // Sin localStorage no persiste, pero la sesión funciona.
  }
}

/** Umbral del mazo si lo define; si no, el global del dispositivo. */
export function deckLeechThreshold(
  deck: { leechThreshold?: number } | null | undefined,
  fallback: number = readLeechThreshold()
): number {
  return deck?.leechThreshold !== undefined
    ? normalizeLeechThreshold(deck.leechThreshold)
    : fallback;
}

/** ¿Los lapsos alcanzan el umbral de sanguijuela? */
export function isLeechLapses(lapses: number, threshold: number): boolean {
  return Number.isFinite(lapses) && lapses >= normalizeLeechThreshold(threshold);
}

/** Valor de `leech:` (acepta el formato antiguo con `::`), o null si no está. */
export function frontmatterLeechValue(
  frontmatter: readonly string[] | undefined
): string | null {
  for (const line of frontmatter || []) {
    const match = line.match(LEECH_LINE);
    if (match) return (match[1] || "").trim().toLowerCase();
  }
  return null;
}

export function isLeechFrontmatter(frontmatter: readonly string[] | undefined): boolean {
  const value = frontmatterLeechValue(frontmatter);
  return value === "true" || value === "yes" || value === "1";
}

export function isLeechPage(page: PageData | null | undefined): boolean {
  return isLeechFrontmatter(page?.frontmatter);
}

/** Añade o actualiza `leech: true` conservando el resto del frontmatter. */
export function markLeechFrontmatter(
  frontmatter: readonly string[] | undefined
): string[] {
  const kept = (frontmatter || []).filter((line) => !LEECH_LINE.test(line));
  return [...kept, `${LEECH_PROPERTY}: true`];
}
