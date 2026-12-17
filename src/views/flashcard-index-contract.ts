/**
 * Contrato del índice derivado de flashcards, compartido por Desktop (Tauri,
 * caché binario en el directorio de datos de la app) y Mobile/web (la
 * misma estructura en `localStorage`).
 *
 * REGLA: Markdown es la fuente de verdad. Este índice es derivado, se puede
 * borrar y reconstruir, y NUNCA es dueño de las propiedades FSRS ni del texto
 * de las tarjetas. Solo acelera: entrega ventanas de IDs al frontend.
 *
 * Si cambia `CARD_INDEX_SCHEMA_VERSION`, el caché viejo se descarta y se
 * reconstruye desde los `.md`. Mantener en espejo con
 * `src-tauri/src/repetition_index.rs`.
 */

/**
 * v4: `card_count` cuenta también las eliminaciones cloze `{{…}}` (antes solo
 * grupos de oclusión); un caché v3 se descarta y se reconstruye desde los `.md`.
 */
export const CARD_INDEX_SCHEMA_VERSION = 4;
export const CARD_INDEX_STORAGE_KEY = "sinnotas-repetition-index-v1";
/** Ruta antigua dentro de la bóveda; el índice actual vive en datos de la app. */
export const CARD_INDEX_RELATIVE_PATH = ".sinnotas/repetition/cards-index.bin";

export type FlashcardIndexCardType = "basic" | "cloze" | "image-occlusion";

export interface CardIndexEntry {
  page_path: string;
  /** Título exacto de la nota (coincide con `pageTitles` de los mazos). */
  page_title: string;
  block_id: string;
  card_type: FlashcardIndexCardType;
  /** FNV-1a del contenido de la tarjeta; permite detectar cambios. */
  fingerprint: number;
  /** Milisegundos epoch; 0 si la tarjeta no tiene vencimiento. */
  due: number;
  /** Traza lenta de estabilidad (FSRS-7). */
  stability: number;
  /** Traza rápida de estabilidad (FSRS-7); 0 si la tarjeta es anterior. */
  stability_fast: number;
  difficulty: number;
  reps: number;
  lapses: number;
  /** Milisegundos epoch del último repaso; 0 si nunca. */
  last_review: number;
  /** 0 nueva, 1 aprendizaje, 2 repaso, 3 reaprendizaje. */
  state: number;
  /** Paso de aprendizaje actual (-1 si no aplica). */
  step: number;
  /** Bits de estado: ver FLAG_*. */
  flags: number;
  /** Tarjetas que produce el bloque (grupos de oclusión o eliminaciones cloze; 1 en el resto). */
  card_count: number;
  search_text: string;
}

/** Bits de `CardIndexEntry.flags` (espejo de Rust). */
export const FLAG_LEECH = 1;
export const FLAG_SUSPENDED = 2;
export const FLAG_BURIED = 4;

export interface CardIndexFile {
  schema_version: number;
  vault_fingerprint: number;
  entries: Record<string, CardIndexEntry>;
}

export type RepetitionOrder = "due" | "new" | "mixed";

/** Parámetros de la consulta paginada que el frontend pide al motor. */
export interface RepetitionQuery {
  deck_id: string | null;
  due_before: number | null;
  limit: number;
  offset: number;
  order: RepetitionOrder;
}

/** El backend devuelve solo IDs + contador, nunca `Flashcard[]` completo. */
export interface CardIdWindow {
  ids: string[];
  total: number;
  offset: number;
}

/** ID estable de una tarjeta derivado de la ruta de nota y del bloque. */
export function cardId(pagePath: string, blockId: string): string {
  return `ci-${pagePath}::${blockId}`;
}

/** FNV-1a de 32 bits, espejo de `fingerprint()` en Rust. */
export function contentFingerprint(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function emptyCardIndex(): CardIndexFile {
  return { schema_version: CARD_INDEX_SCHEMA_VERSION, vault_fingerprint: 0, entries: {} };
}

export function emptyCardIdWindow(): CardIdWindow {
  return { ids: [], total: 0, offset: 0 };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isCardIndexEntry(value: unknown): value is CardIndexEntry {
  if (!isRecord(value)) return false;
  return (
    typeof value.page_path === "string" &&
    typeof value.page_title === "string" &&
    typeof value.block_id === "string" &&
    (value.card_type === "basic" || value.card_type === "cloze" || value.card_type === "image-occlusion") &&
    typeof value.fingerprint === "number" &&
    typeof value.due === "number" &&
    typeof value.stability === "number" &&
    typeof value.stability_fast === "number" &&
    typeof value.difficulty === "number" &&
    typeof value.reps === "number" &&
    typeof value.lapses === "number" &&
    typeof value.last_review === "number" &&
    typeof value.state === "number" &&
    typeof value.step === "number" &&
    typeof value.flags === "number" &&
    typeof value.card_count === "number" &&
    typeof value.search_text === "string"
  );
}

/** Un índice de otra versión (o corrupto) no se usa: se reconstruye. */
export function isCardIndexFile(value: unknown): value is CardIndexFile {
  if (!isRecord(value)) return false;
  if (value.schema_version !== CARD_INDEX_SCHEMA_VERSION) return false;
  if (typeof value.vault_fingerprint !== "number") return false;
  if (!isRecord(value.entries)) return false;
  return Object.values(value.entries).every(isCardIndexEntry);
}

export function serializeCardIndex(index: CardIndexFile): string {
  return JSON.stringify(index);
}

export function parseCardIndex(raw: string | null | undefined): CardIndexFile {
  if (!raw) return emptyCardIndex();
  try {
    const parsed: unknown = JSON.parse(raw);
    return isCardIndexFile(parsed) ? parsed : emptyCardIndex();
  } catch {
    return emptyCardIndex();
  }
}

export function isValidCardIdWindow(value: unknown): value is CardIdWindow {
  if (!isRecord(value)) return false;
  return (
    Array.isArray(value.ids) &&
    value.ids.every((id) => typeof id === "string") &&
    typeof value.total === "number" &&
    typeof value.offset === "number"
  );
}
