import { isTauri } from "@tauri-apps/api/core";
import {
  readFlashcardDeckFilesCmd,
  writeFlashcardDeckFileCmd,
  type FlashcardDeckFilePayload,
} from "../tauri/commands";
import {
  FLASHCARD_DECKS_FILE,
  FLASHCARD_DECKS_LEGACY_DECK_ID,
  FLASHCARD_DECKS_MAX_BYTES,
  FLASHCARD_DECKS_VERSION,
  emptyFlashcardDeckFile,
  findFlashcardDeck,
  mergeFlashcardDeckFiles,
  migrateLegacyFlashcardSelection,
  parseFlashcardDeckFile,
  parseFlashcardDeckRecord,
  serializeFlashcardDeckFile,
  serializeFlashcardDeckRecord,
  updateFlashcardDeck,
  type FlashcardDeckFile,
  type FlashcardDeckRecordFile,
} from "./flashcard-decks";
import {
  FSRS_SETTINGS_KEY,
  normalizeFSRSParameters,
} from "../editor/fsrs-settings";
import type { FSRSParameters } from "../editor/fsrs";

const WEB_DECKS_STORAGE_PREFIX = "sinnotas-flashcard-decks-v1";
const ACTIVE_DECK_STORAGE_PREFIX = "sinnotas-flashcard-active-deck-v1";

function normalizedVaultKey(rootPath: string | null | undefined): string {
  const value = (rootPath ?? "").trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return value || "local";
}

function webDecksStorageKey(rootPath: string | null | undefined): string {
  return `${WEB_DECKS_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
}

function activeDeckStorageKey(rootPath: string | null | undefined): string {
  return `${ACTIVE_DECK_STORAGE_PREFIX}:${normalizedVaultKey(rootPath)}`;
}

function safeGetItem(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // El mazo activo es una preferencia local: si el WebView no permite
    // persistirla, la sesión sigue funcionando hasta cerrar la app.
  }
}

function safeRemoveItem(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // Igual que en `safeSetItem`: no debe romper la sesión.
  }
}

function utf8Size(value: string): number {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(value).length;
  }
  return value.length * 3;
}

/**
 * Lee los ajustes FSRS globales heredados (`sinnotas-fsrs-settings`). Se
 * usa solo para la migración de mazos: desde ahora cada mazo guarda sus
 * propios ajustes, así que la configuración global deja de ser la fuente.
 */
function legacyGlobalFSRSSettings(): FSRSParameters | null {
  const stored = safeGetItem(FSRS_SETTINGS_KEY);
  if (!stored) return null;
  try {
    return normalizeFSRSParameters(JSON.parse(stored));
  } catch {
    return null;
  }
}

export interface LoadedFlashcardDecks {
  file: FlashcardDeckFile;
  activeDeckId: string | null;
}

/** Une el archivo legacy y todos los archivos por mazo (incluye conflictos). */
function mergeDeckSources(files: readonly FlashcardDeckFilePayload[]): FlashcardDeckFile {
  let merged = emptyFlashcardDeckFile();
  for (const file of files) {
    let part: FlashcardDeckFile | null = null;
    if (file.path === FLASHCARD_DECKS_FILE) {
      part = parseFlashcardDeckFile(file.contents);
    } else {
      const record = parseFlashcardDeckRecord(file.contents);
      if (record) part = deckFileFromRecord(record);
    }
    if (part) merged = mergeFlashcardDeckFiles(merged, part);
  }
  return merged;
}

function deckFileFromRecord(record: FlashcardDeckRecordFile): FlashcardDeckFile {
  const deck = record.deck;
  if (!deck) return emptyFlashcardDeckFile();
  return {
    version: FLASHCARD_DECKS_VERSION,
    decks: [deck],
    tombstones: record.deletedAt ? [{ id: deck.id, deletedAt: record.deletedAt }] : [],
  };
}

/**
 * Escribe solo los mazos que cambiaron respecto a lo que hay en disco.
 * Secuencial a propósito: en SAF cada escritura es IPC y no conviene una
 * ráfaga de escrituras concurrentes sobre la misma carpeta.
 */
async function persistDeckChanges(
  current: FlashcardDeckFile,
  merged: FlashcardDeckFile
): Promise<void> {
  const currentById = new Map(current.decks.map((deck) => [deck.id, deck]));
  const mergedById = new Map(merged.decks.map((deck) => [deck.id, deck]));
  const tombstoneById = new Map(merged.tombstones.map((t) => [t.id, t.deletedAt]));

  for (const deck of merged.decks) {
    const previous = currentById.get(deck.id);
    if (previous && JSON.stringify(previous) === JSON.stringify(deck)) continue;
    const serialized = serializeFlashcardDeckRecord(deck);
    if (utf8Size(serialized) > FLASHCARD_DECKS_MAX_BYTES) {
      throw new Error("El archivo de mazos supera el límite permitido.");
    }
    await writeFlashcardDeckFileCmd(deck.id, serialized);
  }

  // Un mazo que ya no está en el resultado fusionado deja lápida en su archivo.
  for (const [id, deletedAt] of tombstoneById) {
    if (mergedById.has(id)) continue;
    const previous = currentById.get(id);
    if (!previous) continue;
    await writeFlashcardDeckFileCmd(id, serializeFlashcardDeckRecord(previous, deletedAt));
  }
}

/**
 * Acceso al archivo de mazos del vault.
 *
 * En Tauri se usa el backend (ruta interna fija, escritura atómica y soporte
 * SAF de Android). En modo web se simula con `localStorage` para que la demo
 * y las pruebas sigan funcionando.
 */
/**
 * Acceso al archivo de mazos del vault.
 *
 * En Tauri cada mazo es un archivo pequeño (más el legacy `decks.json` de
 * solo lectura) para que un conflicto o una corrupción afecte a un mazo, no a
 * todos, y las escrituras SAF sean pequeñas. En modo web se simula con
 * `localStorage` para que la demo y las pruebas sigan funcionando.
 */
export class FlashcardDeckRepository {
  public async load(rootPath: string | null): Promise<FlashcardDeckFile> {
    let file: FlashcardDeckFile;
    if (isTauri()) {
      file = mergeDeckSources(await readFlashcardDeckFilesCmd());
    } else {
      file = parseFlashcardDeckFile(safeGetItem(webDecksStorageKey(rootPath)));
    }
    // Migración: mazos sin ajustes de FSRS heredan los globales antiguos, si
    // los hay, para conservar el comportamiento anterior. Los mazos sin
    // configuración heredan valores por defecto al leerlos (`deckFSRSSettings`).
    if (file.decks.some((deck) => deck.fsrs === undefined)) {
      const legacy = legacyGlobalFSRSSettings();
      if (legacy) {
        file = {
          ...file,
          decks: file.decks.map((deck) =>
            deck.fsrs === undefined ? { ...deck, fsrs: normalizeFSRSParameters(legacy) } : deck
          ),
        };
      }
    }
    return file;
  }

  /**
   * Guarda fusionando con la copia que hay ahora en el vault. Se relee siempre
   * para no pisar cambios que otro dispositivo haya sincronizado mientras esta
   * sesión tenía una copia antigua en memoria.
   */
  public async save(
    rootPath: string | null,
    file: FlashcardDeckFile
  ): Promise<FlashcardDeckFile> {
    const current = await this.load(rootPath);
    const merged = mergeFlashcardDeckFiles(current, file);

    if (isTauri()) {
      await persistDeckChanges(current, merged);
      return merged;
    }

    const serialized = serializeFlashcardDeckFile(merged);
    if (utf8Size(serialized) > FLASHCARD_DECKS_MAX_BYTES) {
      throw new Error("El archivo de mazos supera el límite permitido.");
    }
    const key = webDecksStorageKey(rootPath);
    try {
      globalThis.localStorage?.setItem(key, serialized);
    } catch (error) {
      throw new Error(
        error instanceof Error
          ? `No se pudieron guardar los mazos: ${error.message}`
          : "No se pudieron guardar los mazos."
      );
    }
    return merged;
  }

  public getActiveDeckId(rootPath: string | null): string | null {
    const value = safeGetItem(activeDeckStorageKey(rootPath));
    return value && value.trim() ? value.trim() : null;
  }

  public setActiveDeckId(rootPath: string | null, deckId: string | null): void {
    const key = activeDeckStorageKey(rootPath);
    if (deckId) safeSetItem(key, deckId);
    else safeRemoveItem(key);
  }

  /** Devuelve el id activo solo si el mazo sigue existiendo. */
  public resolveActiveDeckId(
    rootPath: string | null,
    file: FlashcardDeckFile
  ): string | null {
    const stored = this.getActiveDeckId(rootPath);
    if (!stored) return null;
    if (findFlashcardDeck(file, stored)) return stored;
    this.setActiveDeckId(rootPath, null);
    return null;
  }

  /**
   * Guarda los ajustes FSRS de un mazo: actualiza el mazo en el archivo y
   * lo persiste en el vault. El resto de campos del mazo no cambia.
   */
  public async saveDeckSettings(
    rootPath: string | null,
    deckId: string,
    fsrs: FSRSParameters
  ): Promise<FlashcardDeckFile> {
    const file = await this.load(rootPath);
    const updated = updateFlashcardDeck(file, deckId, {
      fsrs: normalizeFSRSParameters(fsrs),
    });
    return this.save(rootPath, updated);
  }

  /**
   * Carga el archivo y, si está vacío, migra la selección antigua del
   * dispositivo. La migración usa un id fijo para que dos equipos que la
   * hagan a la vez acaben en el mismo mazo al fusionar.
   */
  public async loadWithMigration(
    rootPath: string | null,
    legacyFilter: readonly string[] | null
  ): Promise<LoadedFlashcardDecks> {
    let file = await this.load(rootPath);
    const shouldMigrate =
      legacyFilter !== null &&
      file.decks.length === 0 &&
      file.tombstones.length === 0;
    if (shouldMigrate) {
      file = await this.save(
        rootPath,
        migrateLegacyFlashcardSelection(legacyFilter)
      );
      if (findFlashcardDeck(file, FLASHCARD_DECKS_LEGACY_DECK_ID)) {
        this.setActiveDeckId(rootPath, FLASHCARD_DECKS_LEGACY_DECK_ID);
      }
    }
    return {
      file,
      activeDeckId: this.resolveActiveDeckId(rootPath, file),
    };
  }
}

/** Ruta interna usada por el backend; se exporta solo para diagnóstico/tests. */
export const FLASHCARD_DECKS_INTERNAL_PATH = FLASHCARD_DECKS_FILE;
