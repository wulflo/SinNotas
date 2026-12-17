// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { PageData } from "../types";
import { CARD_INDEX_STORAGE_KEY } from "../views/flashcard-index-contract";
import { entriesFromPage, FlashcardIndexStore } from "./flashcard-index-store";

function page(content: string, path = "pages/demo.md"): PageData {
  return {
    id: "p-demo",
    title: "demo",
    path,
    frontmatter: [],
    blocks: [
      {
        id: "b-1",
        type: "text",
        content,
        children: [],
        collapsed: false,
      },
    ],
    blockCount: 1,
    blocksLoaded: true,
    updatedAt: "2026-11-29 00:00",
    updatedAtMs: 0,
    revisions: [],
  };
}

describe("índice derivado web/Mobile", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("extrae tipo, propiedades y texto de búsqueda sin renderizar Markdown", () => {
    const [entry] = entriesFromPage(
      page("Pregunta :: Respuesta #card\ncard-s:: 4.8\ncard-d:: 5.1\ncard-reps:: 3\ndue-date:: 2026-11-30")
    );
    expect(entry.card_type).toBe("basic");
    expect(entry.stability).toBe(4.8);
    expect(entry.difficulty).toBe(5.1);
    expect(entry.reps).toBe(3);
    expect(entry.due).toBe(Date.parse("2026-11-30T00:00:00.000Z"));
    expect(entry.search_text).toContain("pregunta :: respuesta");
    expect(entry.search_text).not.toContain("#card");
  });

  it("detecta cloze y oclusión de imagen", () => {
    expect(entriesFromPage(page("La ==estabilidad== crece #card"))[0].card_type).toBe("cloze");
    expect(
      entriesFromPage(page("![img](assets/x.png)\nimage-occlusions:: []"))[0].card_type
    ).toBe("image-occlusion");
    expect(entriesFromPage(page("Texto sin tarjeta"))).toHaveLength(0);
  });

  it("cuenta las eliminaciones cloze {{…}} en card_count", () => {
    const [braces] = entriesFromPage(page("La {{a}} y la {{b}} importan"));
    expect(braces.card_type).toBe("cloze");
    expect(braces.card_count).toBe(2);
    // Con resaltado manda la tarjeta única histórica.
    expect(entriesFromPage(page("==a== y {{b}}"))[0].card_count).toBe(1);
    // Una sola llave también es una tarjeta.
    expect(entriesFromPage(page("La {{a}} importa"))[0].card_count).toBe(1);
    // Una consulta del editor no es una eliminación cloze.
    expect(entriesFromPage(page("{{query prop:estado=hecho}}"))).toHaveLength(0);
  });

  it("consulta solo IDs, con total y paginación", () => {
    const store = new FlashcardIndexStore();
    store.load();
    store.refreshPage(page("A :: B #card\ndue-date:: 2026-11-30", "pages/a.md"));
    store.refreshPage(page("C :: D #card\ndue-date:: 2026-12-01", "pages/b.md"));
    const first = store.query({ deck_id: null, due_before: null, limit: 1, offset: 0, order: "due" });
    expect(first.ids).toHaveLength(1);
    expect(first.total).toBe(2);
    expect(first.offset).toBe(0);
    const second = store.query({ deck_id: null, due_before: null, limit: 1, offset: 1, order: "due" });
    expect(second.ids[0]).not.toBe(first.ids[0]);
  });

  it("consulta 10.000 entradas devolviendo una ventana acotada", () => {
    const store = new FlashcardIndexStore();
    store.load();
    const entries = store.getIndex().entries;
    for (let index = 0; index < 10_000; index += 1) {
      entries[`ci-pages/note-${index}.md::b-${index}`] = {
        page_path: `pages/note-${index}.md`,
        page_title: `nota ${index}`,
        block_id: `b-${index}`,
        card_type: "basic",
        fingerprint: index,
        due: index + 1,
        stability: 2.5,
        stability_fast: 2.0,
        difficulty: 5,
        reps: 1,
        lapses: 0,
        last_review: 0,
        state: 2,
        step: -1,
        flags: 0,
        card_count: 1,
        search_text: `tarjeta ${index}`,
      };
    }
    const started = performance.now();
    const window = store.query({ deck_id: null, due_before: null, limit: 50, offset: 100, order: "due" });
    const elapsed = performance.now() - started;
    expect(window.ids).toHaveLength(50);
    expect(window.total).toBe(10_000);
    expect(elapsed).toBeLessThan(200);
  });

  it("no reescribe el índice si el contenido de la nota no cambió", () => {
    const store = new FlashcardIndexStore();
    store.load();
    const note = page("Pregunta :: Respuesta #card", "pages/unchanged.md");
    store.refreshPage(note);
    const original = localStorage.setItem.bind(localStorage);
    let writes = 0;
    localStorage.setItem = ((key: string, value: string) => {
      if (key === CARD_INDEX_STORAGE_KEY) writes += 1;
      original(key, value);
    }) as typeof localStorage.setItem;
    try {
      store.refreshPage({ ...note, updatedAtMs: Date.now() + 1000 });
      expect(writes).toBe(0);
    } finally {
      localStorage.setItem = original;
    }
  });

  it("refresca solo la nota guardada y persiste en localStorage", () => {
    const store = new FlashcardIndexStore();
    store.load();
    store.refreshPage(page("A :: B #card", "pages/a.md"));
    store.refreshPage(page("C :: D #card", "pages/b.md"));
    expect(Object.keys(store.getIndex().entries)).toHaveLength(2);

    store.refreshPage(page("A :: B editada #card", "pages/a.md"));
    const ids = Object.keys(store.getIndex().entries);
    expect(ids).toHaveLength(2);
    const edited = Object.values(store.getIndex().entries).find((entry) => entry.page_path === "pages/a.md");
    expect(edited?.search_text).toContain("editada");

    store.refreshVaultFingerprint([
      { ...page("A :: B #card", "pages/a.md"), updatedAtMs: 10 },
      { ...page("C :: D #card", "pages/b.md"), updatedAtMs: 20 },
    ]);
    const fingerprint = store.getIndex().vault_fingerprint;
    expect(fingerprint).not.toBe(0);

    store.removePage("pages/a.md");
    expect(Object.keys(store.getIndex().entries)).toHaveLength(1);
    expect(localStorage.getItem(CARD_INDEX_STORAGE_KEY)).toContain("pages/b.md");
    expect(store.getIndex().vault_fingerprint).toBe(fingerprint);
  });

  it("due conserva minutos/ms y `due_before` es `due <= before`", () => {
    const base = Date.parse("2026-11-30T00:00:00.000Z");
    expect(entriesFromPage(page("A #card\ndue-date:: 2026-11-30"))[0].due).toBe(base);
    expect(entriesFromPage(page("A #card\ndue-date:: 2026-11-30T00:01:00.000Z"))[0].due).toBe(base + 60_000);
    expect(entriesFromPage(page("A #card\ndue-date:: no-date"))[0].due).toBe(0);

    const store = new FlashcardIndexStore();
    store.load();
    store.refreshPage(page("A #card\ndue-date:: 2026-11-30T00:00:00.000Z", "pages/a.md"));
    store.refreshPage(page("B #card\ndue-date:: 2026-11-30T00:01:00.000Z", "pages/b.md"));
    const atBase = store.query({ deck_id: null, due_before: base, limit: 50, offset: 0, order: "due" });
    expect(atBase.ids).toContain("ci-pages/a.md::b-1"); // due == before
    expect(atBase.ids).not.toContain("ci-pages/b.md::b-1"); // +1 min no vencida
    const atPlus1 = store.query({ deck_id: null, due_before: base + 60_000, limit: 50, offset: 0, order: "due" });
    expect(atPlus1.ids).toContain("ci-pages/b.md::b-1");
  });
});
