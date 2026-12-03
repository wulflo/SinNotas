/**
 * Formato v1 del historial de repasos guardado dentro de cada nota Markdown.
 *
 * Es un bloque machine-owned: la app lo conserva en el raw, pero nunca lo
 * muestra en vistas renderizadas. La nota que contiene el bloque es la fuente
 * de la ruta; el evento no guarda `pagePath` ni `pageTitle`.
 */

export const REVIEW_LOG_VERSION = 1;
export const REVIEW_LOG_MARKER = `SINNOTAS-REVIEW-LOG:v${REVIEW_LOG_VERSION}`;
export const REVIEW_LOG_OPEN = `<!-- ${REVIEW_LOG_MARKER}`;
export const REVIEW_LOG_CLOSE = "-->";

export type ReviewLogState = "applied" | "undone";

export interface ReviewLogEvent {
  /** Identificador inmutable del evento. */
  id: string;
  /** Instante ISO del repaso. */
  at: string;
  /** Fecha local YYYY-MM-DD usada por heatmap y estadísticas. */
  date: string;
  /** Dispositivo que originó el evento; delimita undo/redo. */
  deviceId: string;
  /** Última modificación, para resolver duplicados y estado undo/redo. */
  updatedAt: string;
  /** Estado actual del evento. `undone` se añade como evento nuevo. */
  state: ReviewLogState;
  /** Identidad de la tarjeta; el tipo se deriva del prefijo `fc-`. */
  cardId: string;
  /** Identidad del bloque dentro de la nota. */
  blockId: string;
  /** Huella estable del contenido sin FSRS; permite relocalizar la tarjeta. */
  cardFingerprint?: string;
  /** Valoración FSRS del repaso. */
  rating: 1 | 2 | 3 | 4;
  /** Programación FSRS anterior. */
  before: Record<string, unknown>;
  /** Programación FSRS posterior. */
  after: Record<string, unknown>;
}

const MAX_ID_LENGTH = 128;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown, maxLength = MAX_ID_LENGTH): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

/** Campos que no pueden aparecer en un evento v1 del log Markdown. */
export const REVIEW_LOG_FORBIDDEN_FIELDS = [
  "pagePath",
  "pageTitle",
  "cardType",
  "question",
  "answer",
  "content",
] as const;

/** Valida un objeto parseado del log antes de usarlo como evento. */
export function isReviewLogEvent(value: unknown): value is ReviewLogEvent {
  if (!isPlainObject(value)) return false;
  if (REVIEW_LOG_FORBIDDEN_FIELDS.some((field) => field in value)) return false;
  if (!isNonEmptyString(value.id) || !isNonEmptyString(value.deviceId)) return false;
  if (!isNonEmptyString(value.cardId) || !isNonEmptyString(value.blockId)) return false;
  if (!isNonEmptyString(value.at, 64) || !isNonEmptyString(value.updatedAt, 64)) return false;
  if (typeof value.date !== "string" || !DATE_PATTERN.test(value.date)) return false;
  if (value.state !== "applied" && value.state !== "undone") return false;
  if (
    typeof value.rating !== "number" ||
    !Number.isInteger(value.rating) ||
    value.rating < 1 ||
    value.rating > 4
  ) {
    return false;
  }
  if (!isPlainObject(value.before) || !isPlainObject(value.after)) return false;
  if (value.cardFingerprint !== undefined && !isNonEmptyString(value.cardFingerprint, 256)) {
    return false;
  }
  return true;
}

interface PreservedLine {
  text: string;
  eol: string;
}

export interface ReviewLogBlockInfo {
  start: number;
  end: number;
}

export interface ParsedReviewLog {
  events: ReviewLogEvent[];
  /** Índices de línea (respecto al contenido sin BOM) no interpretables. */
  invalidLines: number[];
  block: ReviewLogBlockInfo | null;
  /** true si hay marcadores duplicados, sin cierre o ambigüedad; no se debe reescribir. */
  malformed: boolean;
}

function splitBom(content: string): { bom: string; body: string } {
  return content.startsWith("\uFEFF")
    ? { bom: "\uFEFF", body: content.slice(1) }
    : { bom: "", body: content };
}

function splitLinesPreservingEol(text: string): PreservedLine[] {
  const lines: PreservedLine[] = [];
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\r" && text[index + 1] === "\n") {
      lines.push({ text: text.slice(start, index), eol: "\r\n" });
      index += 1;
      start = index + 1;
    } else if (text[index] === "\n") {
      lines.push({ text: text.slice(start, index), eol: "\n" });
      start = index + 1;
    }
  }
  lines.push({ text: text.slice(start), eol: "" });
  return lines;
}

function joinLines(lines: readonly PreservedLine[]): string {
  return lines.map((line) => `${line.text}${line.eol}`).join("");
}

function detectEol(lines: readonly PreservedLine[], fallback = "\n"): string {
  return lines.find((line) => line.eol.length > 0)?.eol ?? fallback;
}

function isMarkerLine(line: PreservedLine, marker: string): boolean {
  return line.text.trim() === marker;
}

/** Parsea el bloque sin tocar el contenido. Las líneas inválidas se omiten. */
export function parseReviewLog(content: string): ParsedReviewLog {
  const { body } = splitBom(content);
  const lines = splitLinesPreservingEol(body);
  const openIndexes = lines
    .map((line, index) => (isMarkerLine(line, REVIEW_LOG_OPEN) ? index : -1))
    .filter((index) => index >= 0);
  if (openIndexes.length === 0) {
    return { events: [], invalidLines: [], block: null, malformed: false };
  }
  if (openIndexes.length > 1) {
    return { events: [], invalidLines: [], block: null, malformed: true };
  }

  const start = openIndexes[0];
  const closeIndexes = lines
    .map((line, index) => (index > start && isMarkerLine(line, REVIEW_LOG_CLOSE) ? index : -1))
    .filter((index) => index >= 0);
  if (closeIndexes.length !== 1) {
    return { events: [], invalidLines: [], block: null, malformed: true };
  }

  const end = closeIndexes[0];
  const events: ReviewLogEvent[] = [];
  const invalidLines: number[] = [];
  for (let index = start + 1; index < end; index += 1) {
    const raw = lines[index].text.trim();
    if (!raw) continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (isReviewLogEvent(parsed)) events.push(parsed);
      else invalidLines.push(index);
    } catch {
      invalidLines.push(index);
    }
  }
  return { events, invalidLines, block: { start, end }, malformed: false };
}

/** Dedupe por id/updatedAt y orden determinista por at/id. */
export function normalizeReviewLogEvents(
  events: readonly ReviewLogEvent[]
): ReviewLogEvent[] {
  const byId = new Map<string, ReviewLogEvent>();
  for (const event of events) {
    if (!isReviewLogEvent(event)) continue;
    const existing = byId.get(event.id);
    if (!existing || event.updatedAt >= existing.updatedAt) {
      byId.set(event.id, event);
    }
  }
  return [...byId.values()].sort(
    (left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id)
  );
}

function buildBlockLines(events: readonly ReviewLogEvent[], eol: string): PreservedLine[] {
  // El archivo conserva todas las líneas: los eventos de estado comparten id
  // con el repaso original y se resuelven al normalizar en memoria.
  const ordered = [...events].sort(
    (left, right) => left.at.localeCompare(right.at) || left.id.localeCompare(right.id)
  );
  if (ordered.length === 0) return [];
  return [
    { text: REVIEW_LOG_OPEN, eol },
    ...ordered.map((event) => ({ text: JSON.stringify(event), eol })),
    { text: REVIEW_LOG_CLOSE, eol },
  ];
}

function isBlankLine(line: PreservedLine): boolean {
  return line.text.trim().length === 0;
}

/**
 * Reemplaza el bloque por una versión canonicalizada. Si `events` está vacío,
 * elimina el bloque y una línea en blanco adyacente como máximo.
 * Si el bloque actual es ambiguo, devuelve el contenido sin cambios.
 */
export function setReviewLogEvents(
  content: string,
  events: readonly ReviewLogEvent[]
): string {
  const parsed = parseReviewLog(content);
  if (parsed.malformed) return content;

  const { bom, body } = splitBom(content);
  const lines = splitLinesPreservingEol(body);
  const eol = detectEol(lines);
  const blockLines = buildBlockLines(events, eol);

  if (parsed.block) {
    const { start, end } = parsed.block;
    const next = [...lines.slice(0, start), ...blockLines, ...lines.slice(end + 1)];
    if (blockLines.length === 0) {
      if (start > 0 && isBlankLine(next[start - 1])) next.splice(start - 1, 1);
      if (start < next.length && isBlankLine(next[start])) next.splice(start, 1);
    }
    return `${bom}${joinLines(next)}`;
  }

  if (blockLines.length === 0) return content;

  const next = [...lines];
  if (next.length > 0 && next[next.length - 1].eol === "" && next[next.length - 1].text !== "") {
    next[next.length - 1] = { ...next[next.length - 1], eol };
  }
  next.push(...blockLines);
  return `${bom}${joinLines(next)}`;
}

export function removeReviewLogBlock(content: string): string {
  return setReviewLogEvents(content, []);
}
