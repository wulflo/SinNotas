// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ tauri: false }));
const invokeMock = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  isTauri: () => runtime.tauri,
}));

import {
  FLASHCARD_DECKS_LEGACY_DECK_ID,
  addFlashcardDeck,
  deleteFlashcardDeck,
  emptyFlashcardDeckFile,
  findFlashcardDeck,
  parseFlashcardDeckRecord,
  serializeFlashcardDeckRecord,
} from "./flashcard-decks";
import { FlashcardDeckRepository } from "./flashcard-deck-storage";
import { defaultFSRSParams } from "../editor/fsrs";
import { FSRS_SETTINGS_KEY } from "../editor/fsrs-settings";

describe("FlashcardDeckRepository", () => {
  beforeEach(() => {
    runtime.tauri = false;
    invokeMock.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("guarda y lee por bóveda en el fallback web", async () => {
    const repository = new FlashcardDeckRepository();
    const created = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo A", ["Nota"], 1000);
    await repository.save("/vault/uno", created.file);

    const loaded = await repository.load("/vault/uno");
    expect(loaded.decks.map((deck) => deck.name)).toEqual(["Mazo A"]);
    expect((await repository.load("/vault/dos")).decks).toHaveLength(0);
  });

  it("fusiona con la copia actual antes de escribir", async () => {
    const repository = new FlashcardDeckRepository();
    const first = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo A", ["A"], 1000);
    await repository.save("/vault", first.file);
    const second = addFlashcardDeck(first.file, "Mazo B", ["B"], 2000);
    await repository.save("/vault", second.file);

    const loaded = await repository.load("/vault");
    expect(loaded.decks.map((deck) => deck.name).sort()).toEqual([
      "Mazo A",
      "Mazo B",
    ]);
  });

  it("guarda el mazo activo por bóveda y lo invalida si ya no existe", async () => {
    const repository = new FlashcardDeckRepository();
    const file = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000).file;
    const deck = file.decks[0];

    repository.setActiveDeckId("/vault/uno", deck.id);
    expect(repository.getActiveDeckId("/vault/uno")).toBe(deck.id);
    expect(repository.getActiveDeckId("/vault/dos")).toBeNull();
    expect(repository.resolveActiveDeckId("/vault/uno", file)).toBe(deck.id);
    expect(repository.resolveActiveDeckId("/vault/uno", emptyFlashcardDeckFile())).toBeNull();
    expect(repository.getActiveDeckId("/vault/uno")).toBeNull();
  });

  it("migra la selección antigua una sola vez y la deja activa", async () => {
    const repository = new FlashcardDeckRepository();
    const migrated = await repository.loadWithMigration("/vault", ["Nota 1", "Nota 2"]);

    expect(migrated.activeDeckId).toBe(FLASHCARD_DECKS_LEGACY_DECK_ID);
    expect(migrated.file.decks[0].pageTitles).toEqual(["Nota 1", "Nota 2"]);

    // Si ya hay mazos, no se vuelve a migrar ni se duplica.
    const again = await repository.loadWithMigration("/vault", ["Otra"]);
    expect(again.file.decks).toHaveLength(1);
    expect(again.file.decks[0].name).toBe("Selección anterior");
  });

  it("usa los comandos Tauri de mazos por archivo", async () => {
    runtime.tauri = true;
    const repository = new FlashcardDeckRepository();
    const file = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000).file;
    invokeMock.mockResolvedValue([]);

    await repository.load("/vault");
    await repository.save("/vault", file);

    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_flashcard_deck_files");
    // `save` relee el estado actual antes de fusionar.
    expect(invokeMock).toHaveBeenNthCalledWith(2, "read_flashcard_deck_files");
    expect(invokeMock).toHaveBeenNthCalledWith(3, "write_flashcard_deck_file", {
      deckId: file.decks[0].id,
      contents: serializeFlashcardDeckRecord(file.decks[0]),
    });
  });

  it("fusiona copias de conflicto por id y updatedAt", async () => {
    runtime.tauri = true;
    const repository = new FlashcardDeckRepository();
    const base = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000).deck;
    invokeMock.mockResolvedValueOnce([
      {
        path: ".sinnotas/flashcards/decks.viejo.json",
        contents: serializeFlashcardDeckRecord({ ...base, name: "Viejo", updatedAt: 1000 }),
      },
      {
        path: ".sinnotas/flashcards/decks.conflicto.json",
        contents: serializeFlashcardDeckRecord({ ...base, name: "Nuevo", updatedAt: 2000 }),
      },
    ]);

    const loaded = await repository.load("/vault");
    expect(loaded.decks).toHaveLength(1);
    expect(loaded.decks[0].name).toBe("Nuevo");
  });

  it("al borrar un mazo escribe la lápida en su archivo", async () => {
    runtime.tauri = true;
    const repository = new FlashcardDeckRepository();
    const created = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000).file;
    const deck = created.decks[0];
    invokeMock.mockResolvedValueOnce([
      {
        path: ".sinnotas/flashcards/decks.mazo.json",
        contents: serializeFlashcardDeckRecord(deck),
      },
    ]);

    await repository.save("/vault", deleteFlashcardDeck(created, deck.id, 2000));

    const write = invokeMock.mock.calls.find((call) => call[0] === "write_flashcard_deck_file");
    expect(write?.[1]).toMatchObject({ deckId: deck.id });
    const record = parseFlashcardDeckRecord(write?.[1]?.contents as string);
    expect(record?.deletedAt).toBe(2000);
    expect(record?.deck?.name).toBe("Mazo");
  });

  it("rechaza archivos que superan el límite antes de escribir", async () => {
    const repository = new FlashcardDeckRepository();
    const huge = {
      ...emptyFlashcardDeckFile(),
      decks: [
        {
          id: "deck",
          name: "Mazo",
          // 10 000 títulos largos superan el límite de 1 MB del serializador.
          pageTitles: Array.from(
            { length: 10_000 },
            (_, index) => `${index}-${"x".repeat(300)}`
          ),
          createdAt: 1,
          updatedAt: 1,
        },
      ],
    };
    await expect(repository.save("/vault", huge)).rejects.toThrow("límite");
  });

  it("mantiene un mazo migrado encontrado por id", () => {
    const file = addFlashcardDeck(
      emptyFlashcardDeckFile(),
      "Mazo",
      ["A"],
      1000
    ).file;
    expect(findFlashcardDeck(file, file.decks[0].id)?.name).toBe("Mazo");
  });

  it("migra los ajustes FSRS globales antiguos a los mazos que no los tienen", async () => {
    const repository = new FlashcardDeckRepository();
    const legacy = { ...defaultFSRSParams, requestRetention: 0.88 };
    localStorage.setItem(FSRS_SETTINGS_KEY, JSON.stringify(legacy));
    const created = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000);
    expect(created.deck.fsrs).toBeUndefined();
    await repository.save("/vault", created.file);

    const loaded = await repository.load("/vault");
    expect(loaded.decks[0].fsrs?.requestRetention).toBe(0.88);
    expect(loaded.decks[0].fsrs?.maximumInterval).toBe(defaultFSRSParams.maximumInterval);
  });

  it("no asigna ajustes cuando no existe configuración global legada", async () => {
    const repository = new FlashcardDeckRepository();
    localStorage.removeItem(FSRS_SETTINGS_KEY);
    const created = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000);
    await repository.save("/vault", created.file);

    const loaded = await repository.load("/vault");
    expect(loaded.decks[0].fsrs).toBeUndefined();
  });

  it("saveDeckSettings guarda los ajustes FSRS de un mazo", async () => {
    const repository = new FlashcardDeckRepository();
    const created = addFlashcardDeck(emptyFlashcardDeckFile(), "Mazo", ["A"], 1000);
    await repository.save("/vault", created.file);

    const settings = { ...defaultFSRSParams, requestRetention: 0.8, maximumInterval: 250 };
    const saved = await repository.saveDeckSettings("/vault", created.deck.id, settings);
    expect(saved.decks[0].fsrs).toMatchObject({
      requestRetention: 0.8,
      maximumInterval: 250,
    });
    const loaded = await repository.load("/vault");
    expect(loaded.decks[0].fsrs?.requestRetention).toBe(0.8);
  });
});
