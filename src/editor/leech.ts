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
const SUSPENDED_LINE = /^\s*suspended\s*::?\s*(.*)$/i;

/** Qué hacer al llegar al umbral de sanguijuela. */
export type LeechAction = "notify" | "suspend";

export const LEECH_ACTION_STORAGE_KEY = "sinnotas-flashcard-leech-action";

export function normalizeLeechAction(value: unknown): LeechAction {
  return value === "suspend" ? "suspend" : "notify";
}

export function readLeechAction(): LeechAction {
  try {
    return normalizeLeechAction(localStorage.getItem(LEECH_ACTION_STORAGE_KEY));
  } catch {
    return "notify";
  }
}

export function writeLeechAction(action: LeechAction): void {
  try {
    localStorage.setItem(LEECH_ACTION_STORAGE_KEY, normalizeLeechAction(action));
  } catch {
    // Sin localStorage no persiste, pero la sesión funciona.
  }
}

/** Acción del mazo si la define; si no, la global del dispositivo. */
export function deckLeechAction(
  deck: { leechAction?: LeechAction } | null | undefined,
  fallback: LeechAction = readLeechAction()
): LeechAction {
  return deck?.leechAction ? normalizeLeechAction(deck.leechAction) : fallback;
}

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

/** Quita la marca para reactivar la tarjeta. */
export function clearLeechFrontmatter(
  frontmatter: readonly string[] | undefined
): string[] {
  return (frontmatter || []).filter((line) => !LEECH_LINE.test(line));
}

function booleanLine(line: string, pattern: RegExp): boolean {
  const match = line.match(pattern);
  if (!match) return false;
  const value = (match[1] || "").trim().toLowerCase();
  return value === "true" || value === "yes" || value === "1";
}

/** La tarjeta está suspendida (fuera de la cola) por `suspended: true`. */
export function isSuspendedFrontmatter(frontmatter: readonly string[] | undefined): boolean {
  return (frontmatter || []).some((line) => booleanLine(line, SUSPENDED_LINE));
}

export function markSuspendedFrontmatter(
  frontmatter: readonly string[] | undefined
): string[] {
  const kept = (frontmatter || []).filter((line) => !SUSPENDED_LINE.test(line));
  return [...kept, "suspended: true"];
}

export function clearSuspendedFrontmatter(
  frontmatter: readonly string[] | undefined
): string[] {
  return (frontmatter || []).filter((line) => !SUSPENDED_LINE.test(line));
}

export function isSuspendedPage(page: PageData | null | undefined): boolean {
  return isSuspendedFrontmatter(page?.frontmatter);
}

/** Propiedad del bullet que suspende solo esa tarjeta. */
export const SUSPENDED_BLOCK_PROPERTY = "card-suspended";

const SUSPENDED_BLOCK_LINE = new RegExp(`^\\s*${SUSPENDED_BLOCK_PROPERTY}\\s*::?\\s*(.*)$`, "i");

/** La tarjeta (bullet) está suspendida por `card-suspended:: true`. */
export function isSuspendedBlock(content: string | null | undefined): boolean {
  return (content || "")
    .split(/\r?\n/)
    .some((line) => booleanLine(line, SUSPENDED_BLOCK_LINE));
}

/** Añade o actualiza `card-suspended:: true` conservando el resto del bullet. */
export function markSuspendedBlock(content: string): string {
  const lines = content
    .split(/\r?\n/)
    .filter((line) => !SUSPENDED_BLOCK_LINE.test(line));
  return [...lines, `${SUSPENDED_BLOCK_PROPERTY}:: true`].join("\n");
}

/** Quita la suspensión del bullet. */
export function clearSuspendedBlock(content: string): string {
  return content
    .split(/\r?\n/)
    .filter((line) => !SUSPENDED_BLOCK_LINE.test(line))
    .join("\n");
}
