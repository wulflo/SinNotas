import { normalizeDeckTitle } from "../deck-title";
import { normalizeFSRSParameters } from "../editor/fsrs-settings";
import type { FSRSParameters } from "../editor/fsrs";
import { normalizeDailyLimits, type FlashcardDeckLimits } from "./flashcard-limits";
import { normalizeLeechAction, normalizeLeechThreshold, type LeechAction } from "../editor/leech";

/**
 * Mazos personalizados de flashcards.
 *
 * Un mazo es una selección de notas guardada con un nombre. Las notas siguen
 * siendo la fuente de verdad: el mazo solo guarda títulos y se resuelve contra
 * las notas que existan en la bóveda en cada momento.
 *
 * El archivo vive en `.sinnotas/flashcards/decks.json` y se sincroniza con el
 * vault. El mazo activo NO vive aquí: es una preferencia local del dispositivo.
 */

export const FLASHCARD_DECKS_VERSION = 1;
export const FLASHCARD_DECKS_FILE = ".sinnotas/flashcards/decks.json";
export const FLASHCARD_DECKS_MAX_BYTES = 1024 * 1024;
export const FLASHCARD_DECKS_MAX_COUNT = 200;
export const FLASHCARD_DECK_NAME_MAX_LENGTH = 80;
export const FLASHCARD_DECK_PAGES_MAX = 10_000;
export const FLASHCARD_DECKS_TOMBSTONES_MAX = 500;
export const FLASHCARD_DECKS_LEGACY_DECK_ID = "legacy-selection";

export interface FlashcardDeck {
  id: string;
  name: string;
  /** Títulos exactos de las notas que forman el mazo. */
  pageTitles: string[];
  /**
   * Ajustes de FSRS-7 para las notas de este mazo (retención deseada,
   * intervalo máximo, pasos de aprendizaje y pesos). No se comparte con
   * otros mazos: cada uno lleva su propia configuración.
   */
  fsrs?: FSRSParameters;
  /** Límites diarios propios del mazo (si faltan, hereda los globales). */
  limits?: FlashcardDeckLimits;
  /** Lapsos para marcar una tarjeta como sanguijuela (si falta, el global). */
  leechThreshold?: number;
  /** Acción al cruzar el umbral de sanguijuela (avisar o suspender). */
  leechAction?: LeechAction;
  createdAt: number;
  updatedAt: number;
}

export interface FlashcardDeckTombstone {
  id: string;
  deletedAt: number;
}

export interface FlashcardDeckFile {
  version: typeof FLASHCARD_DECKS_VERSION;
  decks: FlashcardDeck[];
  /** Lápidas para que un borrado no reaparezca al fusionar con otro equipo. */
  tombstones: FlashcardDeckTombstone[];
}

export interface FlashcardDeckValidation {
  name: string;
  error: string | null;
}

export function emptyFlashcardDeckFile(): FlashcardDeckFile {
  return {
    version: FLASHCARD_DECKS_VERSION,
    decks: [],
    tombstones: [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Un nombre o título de mazo es texto de una línea, no marcado ni binario. */
const DECK_TEXT_MAX_LENGTH = 512;

function stripControlCharacters(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "");
}

function plainDeckText(value: string, maxLength: number): string {
  return stripControlCharacters(value)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

function safeTimestamp(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

function safeIdentifier(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = stripControlCharacters(value).trim();
  if (!trimmed || trimmed.length > 128) return "";
  return trimmed;
}

/** Normaliza el nombre visible: sin espacios sobrantes al principio o final. */
export function normalizeFlashcardDeckName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Recorta el nombre al límite que acepta el archivo. */
function clampFlashcardDeckName(value: string): string {
  return plainDeckText(value, FLASHCARD_DECK_NAME_MAX_LENGTH);
}

/**
 * Clave de comparación de nombres. No distingue mayúsculas, acentos ni
 * espacios repetidos, para que "Examen" y "exámen" no puedan coexistir.
 */
export function flashcardDeckNameKey(value: string): string {
  return normalizeFlashcardDeckName(value)
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");
}

export function generateFlashcardDeckId(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  return `deck-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Deduplica y limpia la lista de notas de un mazo. */
export function sanitizeFlashcardDeckPageTitles(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const title = plainDeckText(item, DECK_TEXT_MAX_LENGTH);
    if (!title) continue;
    const key = normalizeDeckTitle(title).toLocaleLowerCase("es");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(title);
    if (result.length >= FLASHCARD_DECK_PAGES_MAX) break;
  }
  return result;
}

/**
 * Devuelve un nombre libre. Si ya existe, añade `(2)`, `(3)`…
 * Se usa al importar/fusionar y al crear mazos sin pasar por el formulario.
 */
export function uniqueFlashcardDeckName(
  desired: string,
  decks: readonly FlashcardDeck[],
  ignoreId?: string
): string {
  const base = clampFlashcardDeckName(desired) || "Mazo";
  const used = new Set(
    decks
      .filter((deck) => deck.id !== ignoreId)
      .map((deck) => flashcardDeckNameKey(deck.name))
  );
  if (!used.has(flashcardDeckNameKey(base))) return base;
  let index = 2;
  for (;;) {
    const suffix = ` (${index})`;
    const prefix = base
      .slice(0, Math.max(1, FLASHCARD_DECK_NAME_MAX_LENGTH - suffix.length))
      .trim();
    const candidate = `${prefix}${suffix}`;
    if (!used.has(flashcardDeckNameKey(candidate))) return candidate;
    index += 1;
  }
}

/** Valida el nombre antes de guardarlo. Devuelve `null` si es correcto. */
export function validateFlashcardDeckName(
  name: string,
  decks: readonly FlashcardDeck[],
  ignoreId?: string
): string | null {
  const normalized = normalizeFlashcardDeckName(name);
  if (!normalized) return "El nombre del mazo no puede estar vacío.";
  if (normalized.length > FLASHCARD_DECK_NAME_MAX_LENGTH) {
    return `El nombre no puede superar los ${FLASHCARD_DECK_NAME_MAX_LENGTH} caracteres.`;
  }
  const key = flashcardDeckNameKey(normalized);
  const duplicate = decks.some(
    (deck) => deck.id !== ignoreId && flashcardDeckNameKey(deck.name) === key
  );
  if (duplicate) return "Ya existe un mazo con ese nombre.";
  return null;
}

export function findFlashcardDeck(
  file: FlashcardDeckFile,
  id: string | null | undefined
): FlashcardDeck | null {
  if (!id) return null;
  return file.decks.find((deck) => deck.id === id) ?? null;
}

/**
 * Ajustes de FSRS efectivos de un mazo: sus propios o los por defecto
 * normalizados cuando el mazo no lleva configuración.
 */
export function deckFSRSSettings(deck: FlashcardDeck | null | undefined): FSRSParameters {
  return deck?.fsrs ? normalizeFSRSParameters(deck.fsrs) : normalizeFSRSParameters(null);
}

/** Clave de comparación sin acentos (igual que `flashcardDeckNameKey`). */
function pageTitleKey(title: string): string {
  return normalizeDeckTitle(title)
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");
}

/**
 * Indica si una nota pertenece a un mazo. Comparación normalizada (sine
 * mayúsculas, acentos ni separadores redundantes).
 */
/**
 * Títulos de notas del mazo y de todos sus submazos (`Padre → Hijo`).
 * Es la vista de títulos que usa el índice derivado para filtrar sin leer
 * las notas; coincide con el criterio de repaso de Desktop.
 */
export function flashcardDeckTitlesIncludingChildren(
  file: FlashcardDeckFile,
  deckId: string
): string[] {
  const target = findFlashcardDeck(file, deckId);
  if (!target) return [];
  const key = normalizeDeckTitle(target.name).toLocaleLowerCase("es");
  const titles = new Set<string>();
  for (const deck of file.decks) {
    const deckKey = normalizeDeckTitle(deck.name).toLocaleLowerCase("es");
    const isChild = deck.id === target.id
      || deckKey === key
      || deckKey.startsWith(`${key} → `)
      || deckKey.startsWith(`${key}::`);
    if (!isChild) continue;
    for (const title of deck.pageTitles) titles.add(title);
  }
  return [...titles];
}

export function flashcardDeckContainsPageTitle(deck: FlashcardDeck, pageTitle: string): boolean {
  const key = pageTitleKey(pageTitle);
  return deck.pageTitles.some((title) => pageTitleKey(title) === key);
}

/** Ajustes FSRS del primer mazo que contiene la nota, o `undefined`. */
export function deckFSRSSettingsForPage(
  decks: readonly FlashcardDeck[],
  pageTitle: string
): FSRSParameters | undefined {
  for (const deck of decks) {
    if (flashcardDeckContainsPageTitle(deck, pageTitle)) return deckFSRSSettings(deck);
  }
  return undefined;
}

/** Crea un mazo y lo añade al archivo. Garantiza nombre e id únicos. */
export function addFlashcardDeck(
  file: FlashcardDeckFile,
  name: string,
  pageTitles: readonly string[],
  now = Date.now(),
  fsrsSettings?: FSRSParameters
): { file: FlashcardDeckFile; deck: FlashcardDeck } {
  const timestamp = safeTimestamp(now, Date.now());
  const deck: FlashcardDeck = {
    id: uniqueDeckId(file.decks),
    name: uniqueFlashcardDeckName(name, file.decks),
    pageTitles: sanitizeFlashcardDeckPageTitles(pageTitles),
    fsrs: fsrsSettings ? normalizeFSRSParameters(fsrsSettings) : undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return {
    file: {
      ...file,
      decks: [...file.decks, deck],
    },
    deck,
  };
}

function uniqueDeckId(decks: readonly FlashcardDeck[]): string {
  const used = new Set(decks.map((deck) => deck.id));
  let id = generateFlashcardDeckId();
  while (used.has(id)) id = generateFlashcardDeckId();
  return id;
}

/** Actualiza nombre, notas y/o ajustes FSRS de un mazo existente. */
export function updateFlashcardDeck(
  file: FlashcardDeckFile,
  id: string,
  changes: {
    name?: string;
    pageTitles?: readonly string[];
    fsrs?: FSRSParameters;
    limits?: FlashcardDeckLimits;
    leechThreshold?: number;
    leechAction?: LeechAction;
  },
  now = Date.now()
): FlashcardDeckFile {
  const timestamp = safeTimestamp(now, Date.now());
  let changed = false;
  const decks = file.decks.map((deck) => {
    if (deck.id !== id) return deck;
    changed = true;
    return {
      ...deck,
      name:
        changes.name === undefined
          ? deck.name
          : uniqueFlashcardDeckName(changes.name, file.decks, id),
      pageTitles:
        changes.pageTitles === undefined
          ? deck.pageTitles
          : sanitizeFlashcardDeckPageTitles(changes.pageTitles),
      fsrs:
        changes.fsrs === undefined ? deck.fsrs : normalizeFSRSParameters(changes.fsrs),
      limits:
        changes.limits === undefined ? deck.limits : normalizeDailyLimits(changes.limits),
      leechThreshold:
        changes.leechThreshold === undefined
          ? deck.leechThreshold
          : normalizeLeechThreshold(changes.leechThreshold),
      leechAction:
        changes.leechAction === undefined
          ? deck.leechAction
          : normalizeLeechAction(changes.leechAction),
      updatedAt: timestamp,
    };
  });
  return changed ? { ...file, decks } : file;
}

/**
 * Elimina un mazo y deja una lápida. Las notas no se tocan.
 */
export function deleteFlashcardDeck(
  file: FlashcardDeckFile,
  id: string,
  now = Date.now()
): FlashcardDeckFile {
  if (!file.decks.some((deck) => deck.id === id)) return file;
  const timestamp = safeTimestamp(now, Date.now());
  const tombstones = [
    ...file.tombstones.filter((tombstone) => tombstone.id !== id),
    { id, deletedAt: timestamp },
  ]
    .sort((left, right) => right.deletedAt - left.deletedAt)
    .slice(0, FLASHCARD_DECKS_TOMBSTONES_MAX);
  return {
    ...file,
    decks: file.decks.filter((deck) => deck.id !== id),
    tombstones,
  };
}

/**
 * Resuelve las notas de un mazo contra las notas que existen actualmente.
 *
 * Si no se pasa la lista de notas disponibles, devuelve la selección guardada
 * tal cual (útil antes del primer escaneo). Si se pasa, descarta títulos
 * inexistentes y resuelve alias antiguos de separador (`::` → `→`).
 */
export function resolveFlashcardDeckPageTitles(
  deck: FlashcardDeck,
  availableTitles?: readonly string[]
): string[] {
  if (!availableTitles) return sanitizeFlashcardDeckPageTitles(deck.pageTitles);
  const byNormalizedTitle = new Map(
    availableTitles.map((title) => [
      normalizeDeckTitle(title).toLocaleLowerCase("es"),
      title,
    ])
  );
  const result: string[] = [];
  const seen = new Set<string>();
  for (const title of deck.pageTitles) {
    const actual = byNormalizedTitle.get(
      normalizeDeckTitle(title).toLocaleLowerCase("es")
    );
    if (!actual || seen.has(actual)) continue;
    seen.add(actual);
    result.push(actual);
  }
  return result;
}

export function flashcardDeckPageTitlesEqual(
  left: readonly string[],
  right: readonly string[]
): boolean {
  if (left.length !== right.length) return false;
  const leftKeys = left
    .map((title) => normalizeDeckTitle(title).toLocaleLowerCase("es"))
    .sort();
  const rightKeys = right
    .map((title) => normalizeDeckTitle(title).toLocaleLowerCase("es"))
    .sort();
  return leftKeys.every((key, index) => key === rightKeys[index]);
}

/**
 * Conserva en el mazo las notas que siguen existiendo pero ahora mismo no
 * aparecen en el editor (por ejemplo, porque se quedaron sin tarjetas).
 *
 * El editor solo puede mostrar notas con tarjetas; sin esto, guardar el mazo
 * olvidaría esas notas para siempre. Las notas borradas del vault sí se
 * descartan para no acumular fantasmas.
 */
export function mergeFlashcardDeckSelection(
  selected: readonly string[],
  previous: readonly string[],
  existingTitles: readonly string[],
  editableTitles: readonly string[]
): string[] {
  const existingKeys = new Set(
    existingTitles.map((title) => normalizeDeckTitle(title).toLowerCase())
  );
  const editableKeys = new Set(
    editableTitles.map((title) => normalizeDeckTitle(title).toLowerCase())
  );
  const selectedKeys = new Set(
    selected.map((title) => normalizeDeckTitle(title).toLowerCase())
  );
  const result = [...selected];
  for (const title of previous) {
    const key = normalizeDeckTitle(title).toLowerCase();
    if (selectedKeys.has(key) || !existingKeys.has(key)) continue;
    // Si la nota se podía marcar en el editor, su ausencia significa que el
    // usuario la desmarcó; solo se conservan las que no eran editables.
    if (editableKeys.has(key)) continue;
    selectedKeys.add(key);
    result.push(title);
  }
  return sanitizeFlashcardDeckPageTitles(result);
}

function parseTombstones(value: unknown): FlashcardDeckTombstone[] {
  if (!Array.isArray(value)) return [];
  const result: FlashcardDeckTombstone[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item)) continue;
    const id = safeIdentifier(item.id);
    if (!id || seen.has(id)) continue;
    const deletedAt = safeTimestamp(item.deletedAt);
    if (deletedAt === 0) continue;
    seen.add(id);
    result.push({ id, deletedAt });
    if (result.length >= FLASHCARD_DECKS_TOMBSTONES_MAX) break;
  }
  return result.sort((left, right) => right.deletedAt - left.deletedAt);
}

function parseDeck(value: unknown): FlashcardDeck | null {
  if (!isRecord(value)) return null;
  const id = safeIdentifier(value.id);
  const name =
    typeof value.name === "string" ? clampFlashcardDeckName(value.name) : "";
  if (!id || !name) return null;
  const createdAt = safeTimestamp(value.createdAt);
  const updatedAt = safeTimestamp(value.updatedAt, createdAt);
  return {
    id,
    name,
    pageTitles: sanitizeFlashcardDeckPageTitles(value.pageTitles),
    // Un mazo sin configuración hereda `deckFSRSSettings()` → valores por defecto.
    fsrs: value.fsrs === undefined ? undefined : normalizeFSRSParameters(value.fsrs),
    limits: value.limits === undefined ? undefined : normalizeDailyLimits(value.limits),
    leechThreshold:
      value.leechThreshold === undefined
        ? undefined
        : normalizeLeechThreshold(value.leechThreshold),
    leechAction:
      value.leechAction === undefined ? undefined : normalizeLeechAction(value.leechAction),
    createdAt,
    updatedAt,
  };
}

/** Garantiza nombres únicos; el mazo más reciente conserva el nombre original. */
function ensureUniqueDeckNames(decks: readonly FlashcardDeck[]): FlashcardDeck[] {
  const order = [...decks].sort(
    (left, right) =>
      right.updatedAt - left.updatedAt ||
      right.createdAt - left.createdAt ||
      left.id.localeCompare(right.id)
  );
  const used = new Set<string>();
  const named = new Map<string, FlashcardDeck>();
  for (const deck of order) {
    const key = flashcardDeckNameKey(deck.name);
    if (!key) continue;
    let name = deck.name;
    if (used.has(key)) {
      name = uniqueFlashcardDeckName(
        deck.name,
        order.map((candidate) => named.get(candidate.id) ?? candidate).filter(Boolean)
      );
    }
    used.add(flashcardDeckNameKey(name));
    named.set(deck.id, { ...deck, name });
  }
  return order
    .map((deck) => named.get(deck.id))
    .filter((deck): deck is FlashcardDeck => Boolean(deck));
}

/** Quita mazos cuyo borrado es más reciente que su última edición. */
function applyTombstones(
  decks: readonly FlashcardDeck[],
  tombstones: readonly FlashcardDeckTombstone[]
): FlashcardDeck[] {
  if (tombstones.length === 0) return [...decks];
  const deletedAtById = new Map(
    tombstones.map((tombstone) => [tombstone.id, tombstone.deletedAt])
  );
  return decks.filter((deck) => {
    const deletedAt = deletedAtById.get(deck.id);
    return deletedAt === undefined || deck.updatedAt > deletedAt;
  });
}

/** El límite se mide en bytes UTF-8, igual que en la escritura y en Rust. */
function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(value).length;
  return value.length * 3;
}

/** Lee y valida un archivo. Cualquier dato inválido se descarta sin romper. */
export function parseFlashcardDeckFile(
  raw: string | null | undefined
): FlashcardDeckFile {
  if (!raw || utf8ByteLength(raw) > FLASHCARD_DECKS_MAX_BYTES) {
    return emptyFlashcardDeckFile();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyFlashcardDeckFile();
  }
  if (!isRecord(parsed) || parsed.version !== FLASHCARD_DECKS_VERSION) {
    return emptyFlashcardDeckFile();
  }

  const tombstones = parseTombstones(parsed.tombstones);
  const seenIds = new Set<string>();
  const decks: FlashcardDeck[] = [];
  if (Array.isArray(parsed.decks)) {
    for (const item of parsed.decks) {
      const deck = parseDeck(item);
      if (!deck || seenIds.has(deck.id)) continue;
      seenIds.add(deck.id);
      decks.push(deck);
      if (decks.length >= FLASHCARD_DECKS_MAX_COUNT) break;
    }
  }

  return {
    version: FLASHCARD_DECKS_VERSION,
    decks: ensureUniqueDeckNames(
      applyTombstones(decks, tombstones)
    ).slice(0, FLASHCARD_DECKS_MAX_COUNT),
    tombstones,
  };
}

export function serializeFlashcardDeckFile(file: FlashcardDeckFile): string {
  return JSON.stringify({
    version: FLASHCARD_DECKS_VERSION,
    decks: file.decks.map((deck) => ({
      id: deck.id,
      name: deck.name,
      pageTitles: deck.pageTitles,
      fsrs: deck.fsrs,
      limits: deck.limits,
      leechThreshold: deck.leechThreshold,
      leechAction: deck.leechAction,
      createdAt: deck.createdAt,
      updatedAt: deck.updatedAt,
    })),
    tombstones: file.tombstones.map((tombstone) => ({
      id: tombstone.id,
      deletedAt: tombstone.deletedAt,
    })),
  });
}

/**
 * Un archivo por mazo en `.sinnotas/flashcards/decks.<id>.json`.
 *
 * El registro es autosuficiente: lleva el mazo entero y, si se borró, su
 * `deletedAt` como lápida. Así crear, renombrar, editar o borrar un mazo toca
 * un solo archivo pequeño, y una copia de conflicto del sincronizador se
 * fusiona por id/`updatedAt` en vez de perder datos.
 */
export const FLASHCARD_DECK_RECORD_VERSION = 1;

export interface FlashcardDeckRecordFile {
  version: typeof FLASHCARD_DECK_RECORD_VERSION;
  deck: FlashcardDeck | null;
  deletedAt?: number;
}

export function serializeFlashcardDeckRecord(
  deck: FlashcardDeck | null,
  deletedAt?: number
): string {
  const record: FlashcardDeckRecordFile = {
    version: FLASHCARD_DECK_RECORD_VERSION,
    deck,
  };
  if (deletedAt && deletedAt > 0) record.deletedAt = deletedAt;
  return JSON.stringify(record);
}

/** Devuelve `null` si el archivo no es un registro válido de un mazo. */
export function parseFlashcardDeckRecord(raw: string): FlashcardDeckRecordFile | null {
  if (!raw || utf8ByteLength(raw) > FLASHCARD_DECKS_MAX_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || parsed.version !== FLASHCARD_DECK_RECORD_VERSION) return null;
  const deck = parsed.deck === null || parsed.deck === undefined ? null : parseDeck(parsed.deck);
  if (parsed.deck !== null && parsed.deck !== undefined && !deck) return null;
  if (!deck) return null;
  const deletedAt = safeTimestamp(parsed.deletedAt);
  return {
    version: FLASHCARD_DECK_RECORD_VERSION,
    deck,
    deletedAt: deletedAt > 0 ? deletedAt : undefined,
  };
}

/**
 * Fusiona dos copias del archivo (por ejemplo, otro dispositivo).
 *
 * - Gana la edición con `updatedAt` más reciente.
 * - Una lápida gana si es igual o posterior a la última edición.
 * - Los nombres duplicados se renombran con sufijo.
 */
export function mergeFlashcardDeckFiles(
  current: FlashcardDeckFile,
  incoming: FlashcardDeckFile
): FlashcardDeckFile {
  const tombstonesById = new Map<string, FlashcardDeckTombstone>();
  for (const tombstone of [...current.tombstones, ...incoming.tombstones]) {
    const existing = tombstonesById.get(tombstone.id);
    if (!existing || tombstone.deletedAt > existing.deletedAt) {
      tombstonesById.set(tombstone.id, tombstone);
    }
  }
  const tombstones = [...tombstonesById.values()]
    .sort((left, right) => right.deletedAt - left.deletedAt)
    .slice(0, FLASHCARD_DECKS_TOMBSTONES_MAX);

  const decksById = new Map<string, FlashcardDeck>();
  for (const deck of [...current.decks, ...incoming.decks]) {
    const existing = decksById.get(deck.id);
    if (!existing || deck.updatedAt >= existing.updatedAt) {
      decksById.set(deck.id, deck);
    }
  }

  return {
    version: FLASHCARD_DECKS_VERSION,
    decks: ensureUniqueDeckNames(
      applyTombstones([...decksById.values()], tombstones)
    ).slice(0, FLASHCARD_DECKS_MAX_COUNT),
    tombstones,
  };
}

/**
 * Migra la selección antigua (`sinnotas-flashcard-pages`) a un mazo.
 *
 * Usa un id fijo para que dos dispositivos que migren a la vez no creen dos
 * mazos distintos: la fusión los unifica.
 */
export function migrateLegacyFlashcardSelection(
  legacyFilter: readonly string[] | null,
  now = Date.now()
): FlashcardDeckFile {
  if (legacyFilter === null) return emptyFlashcardDeckFile();
  const timestamp = safeTimestamp(now, Date.now());
  return {
    version: FLASHCARD_DECKS_VERSION,
    decks: [
      {
        id: FLASHCARD_DECKS_LEGACY_DECK_ID,
        name: "Selección anterior",
        pageTitles: sanitizeFlashcardDeckPageTitles(legacyFilter),
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    tombstones: [],
  };
}
