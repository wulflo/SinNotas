/**
 * Ring global de deshacer/rehacer.
 *
 * Modelo en memoria v2 (JSON). El texto `R3` de
 * `.sinnotas/progress/review-ring.txt` se conserva SOLO para leer/migrar el
 * historial antiguo: la fuente nueva vive en la caché local de la app.
 *
 * Máximo 10 repasos. Guarda la identidad de la tarjeta y los snapshots FSRS
 * anterior/posterior para poder deshacer, pero nunca el texto de la tarjeta.
 */

import type { FSRSRating } from "./fsrs";
import type { CardScheduleSnapshot } from "../views/flashcards-manager";
import {
  parseCompactSnapshot,
  serializeCompactSnapshot,
} from "./fsrs-snapshot-format";
import { escapeField, splitEscapedFields, unescapeField } from "./escaped-fields";

/** Versión del formato de texto legacy (solo lectura/migración). */
export const REVIEW_RING_VERSION = 1;
/** Versión del ring JSON que vive en la caché local de la app. */
export const REVIEW_RING_JSON_VERSION = 2;
/** Ruta legacy en la bóveda; no se vuelve a escribir. */
export const REVIEW_RING_PATH = ".sinnotas/progress/review-ring.txt";
export const REVIEW_RING_HEADER = `SINNOTAS-REVIEW-RING:v${REVIEW_RING_VERSION}`;
export const REVIEW_RING_LIMIT = 10;
export const MAX_REVIEW_RING_BYTES = 1024 * 1024;
export const REVIEW_RING_PREFIX = "R3";

export type ReviewRingState = "applied" | "undone";

export interface ReviewRingEvent {
  id: string;
  /** Última modificación; resuelve duplicados entre dispositivos. */
  updatedAt: string;
  /** Instante ISO del repaso original. */
  at: string;
  /** Fecha local `YYYY-MM-DD`. */
  date: string;
  deviceId: string;
  pageId: string;
  blockId: string;
  cardId: string;
  rating: FSRSRating;
  /** Huella estable de la tarjeta, sin texto. */
  cardFingerprint?: string;
  before: CardScheduleSnapshot;
  after: CardScheduleSnapshot;
  state: ReviewRingState;
}

export interface ReviewRingFile {
  version: typeof REVIEW_RING_JSON_VERSION;
  events: ReviewRingEvent[];
}

export type ReviewRingErrorCode =
  | "too-large"
  | "too-many-events"
  | "bad-header"
  | "unsupported-version"
  | "invalid-line";

export interface ReviewRingParseError {
  code: ReviewRingErrorCode;
  message: string;
  line?: number;
}

export type ReviewRingParseResult =
  | { ok: true; ring: ReviewRingFile }
  | { ok: false; error: ReviewRingParseError };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ID_LENGTH = 256;
const FIELD_COUNT = 14;

export function emptyReviewRing(): ReviewRingFile {
  return { version: REVIEW_RING_JSON_VERSION, events: [] };
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length * 3;
}

function isNonEmptyString(value: unknown, maxLength = MAX_ID_LENGTH): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= maxLength &&
    !/[\u0000-\u001F\u007F]/.test(value)
  );
}

function isValidIso(value: string): boolean {
  return Number.isFinite(Date.parse(value));
}

function parseRating(value: string): FSRSRating | undefined {
  if (!/^[1-4]$/.test(value)) return undefined;
  return Number(value) as FSRSRating;
}

function parseEventLine(line: string): ReviewRingEvent | undefined {
  const fields = splitEscapedFields(line, "|").map(unescapeField);
  if (fields.length !== FIELD_COUNT || fields[0] !== REVIEW_RING_PREFIX) return undefined;
  const [
    ,
    id,
    updatedAt,
    at,
    date,
    deviceId,
    pageId,
    blockId,
    cardId,
    ratingRaw,
    fingerprint,
    beforeRaw,
    afterRaw,
    state,
  ] = fields;
  if (
    !isNonEmptyString(id) ||
    !isNonEmptyString(updatedAt) ||
    !isNonEmptyString(at) ||
    !isNonEmptyString(date) ||
    !isNonEmptyString(deviceId) ||
    !isNonEmptyString(pageId) ||
    !isNonEmptyString(blockId) ||
    !isNonEmptyString(cardId)
  ) {
    return undefined;
  }
  if (!isValidIso(updatedAt) || !isValidIso(at) || !DATE_PATTERN.test(date)) return undefined;
  const rating = parseRating(ratingRaw);
  if (rating === undefined) return undefined;
  if (state !== "applied" && state !== "undone") return undefined;
  const before = parseCompactSnapshot(beforeRaw);
  const after = parseCompactSnapshot(afterRaw);
  if (!before || !after) return undefined;
  if (fingerprint.length > MAX_ID_LENGTH) return undefined;
  return {
    id,
    updatedAt,
    at,
    date,
    deviceId,
    pageId,
    blockId,
    cardId,
    rating,
    cardFingerprint: fingerprint.length > 0 ? fingerprint : undefined,
    before,
    after,
    state,
  };
}

/** Parsea sin lanzar; una línea inválida invalida el archivo completo. */
export function parseReviewRing(raw: string | null | undefined): ReviewRingParseResult {
  if (!raw || raw.trim().length === 0) return { ok: true, ring: emptyReviewRing() };
  if (utf8Size(raw) > MAX_REVIEW_RING_BYTES) {
    return {
      ok: false,
      error: { code: "too-large", message: "El ring de repasos supera 1 MB." },
    };
  }
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/);
  const header = (lines.shift() ?? "").trim();
  if (header !== REVIEW_RING_HEADER) {
    if (header.startsWith("SINNOTAS-REVIEW-RING:v")) {
      return {
        ok: false,
        error: { code: "unsupported-version", message: `Versión no soportada: ${header}` },
      };
    }
    return {
      ok: false,
      error: { code: "bad-header", message: "Falta la cabecera SINNOTAS-REVIEW-RING:v1." },
    };
  }

  const events: ReviewRingEvent[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    const event = parseEventLine(line);
    if (!event) {
      return {
        ok: false,
        error: {
          code: "invalid-line",
          message: `Línea de ring inválida: ${line.slice(0, 120)}`,
          line: index + 2,
        },
      };
    }
    events.push(event);
  }
  if (events.length > REVIEW_RING_LIMIT) {
    return {
      ok: false,
      error: {
        code: "too-many-events",
        message: `El ring tiene ${events.length} repasos; el máximo es ${REVIEW_RING_LIMIT}.`,
      },
    };
  }
  return { ok: true, ring: normalizeRing(events) };
}

function eventKey(event: ReviewRingEvent): string {
  return `${event.cardFingerprint ?? ""}|${serializeCompactSnapshot(event.before)}|${serializeCompactSnapshot(event.after)}`;
}

/** Gana `updatedAt` mayor; empate: `at`, luego `undone`, luego contenido. */
function isNewer(candidate: ReviewRingEvent, existing: ReviewRingEvent): boolean {
  if (candidate.updatedAt !== existing.updatedAt) return candidate.updatedAt > existing.updatedAt;
  if (candidate.at !== existing.at) return candidate.at > existing.at;
  if (candidate.state !== existing.state) return candidate.state === "undone";
  return eventKey(candidate) > eventKey(existing);
}

function normalizeRing(events: readonly ReviewRingEvent[]): ReviewRingFile {
  const byId = new Map<string, ReviewRingEvent>();
  for (const event of events) {
    const existing = byId.get(event.id);
    if (!existing || isNewer(event, existing)) byId.set(event.id, event);
  }
  const ordered = [...byId.values()].sort(
    (left, right) =>
      left.updatedAt.localeCompare(right.updatedAt) ||
      left.at.localeCompare(right.at) ||
      left.id.localeCompare(right.id)
  );
  return { version: REVIEW_RING_JSON_VERSION, events: ordered.slice(-REVIEW_RING_LIMIT) };
}

/** Serializa como máximo 10 eventos; lanza si supera 1 MB. */
export function serializeReviewRing(ring: ReviewRingFile): string {
  const normalized = normalizeRing(ring.events);
  const lines = normalized.events.map((event) =>
    [
      REVIEW_RING_PREFIX,
      escapeField(event.id),
      escapeField(event.updatedAt),
      escapeField(event.at),
      escapeField(event.date),
      escapeField(event.deviceId),
      escapeField(event.pageId),
      escapeField(event.blockId),
      escapeField(event.cardId),
      String(event.rating),
      escapeField(event.cardFingerprint ?? ""),
      escapeField(serializeCompactSnapshot(event.before)),
      escapeField(serializeCompactSnapshot(event.after)),
      event.state,
    ].join("|")
  );
  const output = `${REVIEW_RING_HEADER}\n${lines.length > 0 ? `${lines.join("\n")}\n` : ""}`;
  if (utf8Size(output) > MAX_REVIEW_RING_BYTES) {
    throw new RangeError("El ring de repasos supera 1 MB.");
  }
  return output;
}

/* ==================== Ring JSON v2 (caché local) ==================== */

const SNAPSHOT_NUMERIC_KEYS = [
  "stability",
  "difficulty",
  "stabilityFast",
  "reps",
  "lapses",
  "intervalDays",
  "easeFactor",
  "state",
  "learningStep",
] as const;
const SNAPSHOT_TEXT_KEYS = ["lastReviewDate", "dueDate"] as const;
const EVENT_KEYS = new Set([
  "id",
  "updatedAt",
  "at",
  "date",
  "deviceId",
  "pageId",
  "blockId",
  "cardId",
  "rating",
  "cardFingerprint",
  "before",
  "after",
  "state",
]);

/** Snapshot FSRS en JSON; claves desconocidas se rechazan (sin contrabando). */
function parseSnapshotJson(value: unknown): CardScheduleSnapshot | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  const snapshot: Record<string, number | string> = {};
  for (const key of SNAPSHOT_NUMERIC_KEYS) {
    const field = source[key];
    if (field === undefined) continue;
    if (typeof field !== "number" || !Number.isFinite(field)) return undefined;
    snapshot[key] = field;
  }
  for (const key of SNAPSHOT_TEXT_KEYS) {
    const field = source[key];
    if (field === undefined) continue;
    if (typeof field !== "string" || field.length === 0 || field.length > 128) {
      return undefined;
    }
    snapshot[key] = field;
  }
  for (const key of Object.keys(source)) {
    if (
      !(SNAPSHOT_NUMERIC_KEYS as readonly string[]).includes(key) &&
      !(SNAPSHOT_TEXT_KEYS as readonly string[]).includes(key)
    ) {
      return undefined;
    }
  }
  return snapshot as CardScheduleSnapshot;
}

function parseEventJson(value: unknown): ReviewRingEvent | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const source = value as Record<string, unknown>;
  for (const key of Object.keys(source)) {
    if (!EVENT_KEYS.has(key)) return undefined;
  }
  const text = (key: string): string | undefined =>
    isNonEmptyString(source[key]) ? (source[key] as string) : undefined;
  const id = text("id");
  const updatedAt = text("updatedAt");
  const at = text("at");
  const date = text("date");
  const deviceId = text("deviceId");
  const pageId = text("pageId");
  const blockId = text("blockId");
  const cardId = text("cardId");
  if (!id || !updatedAt || !at || !date || !deviceId || !pageId || !blockId || !cardId) {
    return undefined;
  }
  if (!isValidIso(updatedAt) || !isValidIso(at) || !DATE_PATTERN.test(date)) return undefined;
  const rating = source.rating;
  if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 4) {
    return undefined;
  }
  const state = source.state;
  if (state !== "applied" && state !== "undone") return undefined;
  const before = parseSnapshotJson(source.before);
  const after = parseSnapshotJson(source.after);
  if (!before || !after) return undefined;
  const fingerprint = source.cardFingerprint;
  if (fingerprint !== undefined && typeof fingerprint !== "string") return undefined;
  if (
    typeof fingerprint === "string" &&
    fingerprint.length > 0 &&
    !isNonEmptyString(fingerprint)
  ) {
    return undefined;
  }
  return {
    id,
    updatedAt,
    at,
    date,
    deviceId,
    pageId,
    blockId,
    cardId,
    rating: rating as FSRSRating,
    ...(typeof fingerprint === "string" && fingerprint.length > 0
      ? { cardFingerprint: fingerprint }
      : {}),
    before,
    after,
    state,
  };
}

/** Parsea el ring JSON v2 de la caché local; no lanza. */
export function parseReviewRingJson(
  raw: string | null | undefined
): ReviewRingParseResult {
  if (!raw || raw.trim().length === 0) return { ok: true, ring: emptyReviewRing() };
  if (utf8Size(raw) > MAX_REVIEW_RING_BYTES) {
    return {
      ok: false,
      error: { code: "too-large", message: "El ring de repasos supera 1 MB." },
    };
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {
      ok: false,
      error: { code: "invalid-line", message: "El ring no es JSON válido." },
    };
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return {
      ok: false,
      error: { code: "invalid-line", message: "El ring JSON debe ser un objeto." },
    };
  }
  const file = data as Record<string, unknown>;
  if (file.version !== REVIEW_RING_JSON_VERSION) {
    return {
      ok: false,
      error: {
        code: "unsupported-version",
        message: `Versión no soportada: ${String(file.version)}`,
      },
    };
  }
  if (!Array.isArray(file.events)) {
    return {
      ok: false,
      error: { code: "invalid-line", message: "El ring JSON no tiene una lista de eventos." },
    };
  }
  const events: ReviewRingEvent[] = [];
  for (let index = 0; index < file.events.length; index += 1) {
    const event = parseEventJson(file.events[index]);
    if (!event) {
      return {
        ok: false,
        error: {
          code: "invalid-line",
          message: `Evento de ring inválido en la posición ${index + 1}.`,
          line: index + 2,
        },
      };
    }
    events.push(event);
  }
  if (events.length > REVIEW_RING_LIMIT) {
    return {
      ok: false,
      error: {
        code: "too-many-events",
        message: `El ring tiene ${events.length} repasos; el máximo es ${REVIEW_RING_LIMIT}.`,
      },
    };
  }
  return { ok: true, ring: normalizeRing(events) };
}

/** Serializa el ring JSON v2; lanza si supera 1 MB. */
export function serializeReviewRingJson(ring: ReviewRingFile): string {
  const normalized = normalizeRing(ring.events);
  const output = JSON.stringify({
    version: REVIEW_RING_JSON_VERSION,
    events: normalized.events,
  });
  if (utf8Size(output) > MAX_REVIEW_RING_BYTES) {
    throw new RangeError("El ring de repasos supera 1 MB.");
  }
  return output;
}

/** Merge por `id`/`updatedAt`; conserva los 10 más recientes. */
export function mergeReviewRing(...rings: readonly ReviewRingFile[]): ReviewRingFile {
  return normalizeRing(rings.flatMap((ring) => ring.events));
}

/** Añade o actualiza un evento y aplica el tope de 10. */
export function appendReviewRing(ring: ReviewRingFile, event: ReviewRingEvent): ReviewRingFile {
  return normalizeRing([...ring.events, event]);
}

/**
 * Devuelve los eventos que SOBREVIVEN a un borrado por ámbito. `previous`
 * borra años anteriores, `current` borra solo el año indicado y `all` no deja
 * nada.
 */
export function filterReviewRingScope(
  ring: ReviewRingFile,
  scope: "all" | "previous" | "current",
  year: number
): ReviewRingFile {
  if (scope === "all") return emptyReviewRing();
  const prefix = String(year);
  return {
    version: REVIEW_RING_JSON_VERSION,
    events: ring.events.filter((event) =>
      scope === "previous" ? event.at >= prefix : !event.at.startsWith(prefix)
    ),
  };
}

/** Purga los eventos de las tarjetas cuyo FSRS se ha reiniciado. */
export function purgeReviewRingCards(
  ring: ReviewRingFile,
  cardIds: Iterable<string>
): ReviewRingFile {
  const ids = new Set(cardIds);
  return {
    version: REVIEW_RING_JSON_VERSION,
    events: ring.events.filter((event) => !ids.has(event.cardId)),
  };
}
