import { describe, expect, it, vi } from "vitest";
import { FlashcardLoader, type FlashcardLoadProgress, type FlashcardVersion } from "./flashcard-loader";
import { FlashcardsManager } from "./flashcards-manager";
import { BlockNode, PageData } from "../types";

function makePage(id: string, title: string, cardContent: string): PageData {
  const block: BlockNode = { id: `${id}-b1`, type: "text", content: cardContent, children: [] };
  return { id, title, path: `notes/${title}.md`, blocks: [block] };
}

function makePages(count: number): PageData[] {
  return Array.from({ length: count }, (_value, index) =>
    makePage(`p${index}`, `Nota ${index}`, `Pregunta ${index} #card`)
  );
}

function makeDryPage(id: string, title: string): PageData {
  return { id, title, path: `notes/${title}.md`, blocks: [], blocksLoaded: false };
}

function load(
  loader: FlashcardLoader,
  pages: PageData[],
  version: FlashcardVersion,
  onProgress?: (progress: FlashcardLoadProgress) => void
): Promise<void> {
  return new Promise((resolve) => {
    loader.load(pages, version, { order: "new-first", onProgress, onDone: () => resolve() });
  });
}

describe("FlashcardLoader", () => {
  it("aplica las tarjetas al manager solo cuando termina el escaneo", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = makePages(20);
    const progress: FlashcardLoadProgress[] = [];

    const done = load(loader, pages, 1, (value) => progress.push(value));
    expect(manager.getAllCardsCount()).toBe(0);
    expect(loader.isLoading()).toBe(true);

    await done;

    expect(loader.isLoading()).toBe(false);
    expect(manager.getAllCardsCount()).toBe(20);
    expect(progress.some((value) => value.done)).toBe(true);
    expect(progress[progress.length - 1]).toMatchObject({
      scannedPages: 20,
      totalPages: 20,
      cards: 20,
      done: true,
      fromCache: false,
    });
    expect(loader.getCachedCards(pages, 1)).toBe(manager.getAllCards());
  });

  it("reutiliza la caché sin volver a escanear páginas", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = makePages(5);

    await load(loader, pages, 4);
    const cached = loader.getCachedCards(pages, 4);
    expect(cached).not.toBeNull();

    const scanSpy = vi.spyOn(manager, "scanPages");
    let cachedProgress: FlashcardLoadProgress | null = null;
    await load(loader, pages, 4, (value) => {
      cachedProgress = value;
    });

    expect(scanSpy).not.toHaveBeenCalled();
    expect(cachedProgress).toMatchObject({ done: true, fromCache: true, cards: 5 });
    expect(loader.getCachedCards(pages, 4)).toBe(cached);
  });

  it("rescanear tras invalidar la caché o cambiar la versión del vault", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = makePages(3);

    await load(loader, pages, 1);
    const firstCards = loader.getCachedCards(pages, 1);
    expect(firstCards).not.toBeNull();

    loader.invalidate();
    expect(loader.getCachedCards(pages, 1)).toBeNull();

    const scanSpy = vi.spyOn(manager, "scanPages");
    await load(loader, pages, 2);

    expect(scanSpy).toHaveBeenCalled();
    expect(loader.getCachedCards(pages, 2)).not.toBe(firstCards);
  });

  it("completa de inmediato un vault vacío", () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const emptyPages: PageData[] = [];
    let done = false;

    loader.load(emptyPages, 1, {
      order: "new-first",
      onDone: () => {
        done = true;
      },
    });

    expect(done).toBe(true);
    expect(loader.isLoading()).toBe(false);
    expect(loader.getCachedCards(emptyPages, 1)).toEqual([]);
  });

  it("indexa texto plano normalizado para la búsqueda", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = [
      makePage("p1", "Biología", "Pregunta <b>Ágil</b> con <i>acentos</i> #card"),
    ];

    await load(loader, pages, 1);

    const [card] = manager.getAllCards();
    expect(card.searchText).toContain("biologia");
    expect(card.searchText).toContain("agil");
    expect(card.searchText).toContain("acentos");
    expect(card.searchText).not.toContain("<b>");
  });

  it("detecta una tarjeta recién creada en un rescaneo incremental", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = [makePage("p1", "Nota", "Solo texto, sin tarjeta")];
    const epochs = new Map([["notes/Nota.md", 1]]);
    const version = {
      getStructural: () => 1,
      getPageVersion: (page: PageData) => epochs.get(page.path) ?? 0,
    };
    const loadWithVersion = (): Promise<void> =>
      new Promise((resolve) => {
        loader.load(pages, version, { order: "new-first", onDone: () => resolve() });
      });

    await loadWithVersion();
    expect(manager.getAllCardsCount()).toBe(0);
    expect(loader.isFresh(pages, version)).toBe(true);

    // El usuario añade `#card` a la nota: sube su epoch y la caché deja de
    // ser fresca, aunque `getCachedCards` siga devolviendo las tarjetas
    // anteriores para las vistas que toleran datos parciales.
    pages[0].blocks[0].content = "Pregunta #card";
    epochs.set("notes/Nota.md", 2);
    expect(loader.isFresh(pages, version)).toBe(false);

    await loadWithVersion();

    expect(manager.getAllCardsCount()).toBe(1);
    expect(manager.getPagesWithCards()).toContain("Nota");
    expect(loader.isFresh(pages, version)).toBe(true);
  });

  it("no entrega un onDone viejo si la nota cambia mientras corre el escaneo", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = [makePage("p1", "Nota", "Solo texto, sin tarjeta")];
    const epochs = new Map([["notes/Nota.md", 1]]);
    const version = {
      getStructural: () => 1,
      getPageVersion: (page: PageData) => epochs.get(page.path) ?? 0,
    };

    // Primer escaneo: aún no ha empezado (el loader cede con setTimeout).
    loader.load(pages, version, { order: "new-first", onDone: () => undefined });
    // El usuario edita la nota antes de que se escanee ese bloque.
    pages[0].blocks[0].content = "Pregunta #card";
    epochs.set("notes/Nota.md", 2);

    let latest: readonly unknown[] = [];
    await new Promise<void>((resolve) => {
      loader.load(pages, version, {
        order: "new-first",
        onDone: (cards) => {
          latest = cards;
          resolve();
        },
      });
    });

    expect(latest).toHaveLength(1);
    expect(manager.getAllCards()[0].question).toBe("Pregunta");
  });

  it("hidrata los lotes sin bloques antes de escanearlos (FASE 4-D)", async () => {
    const manager = new FlashcardsManager();
    const hydrated: string[] = [];
    const loader = new FlashcardLoader(manager, (chunk) => {
      // Simula lo que hace vault.loadPagesCached: muta en sitio las notas
      // del vault con el contenido de Rust.
      chunk.forEach((page) => {
      if (page.blocksLoaded === false) {
        page.blocks = makePage(page.id, page.title, `Pregunta ${page.id} #card`)
          .blocks;
        page.blocksLoaded = true;
        hydrated.push(page.id);
        }
      });
    });

    const pages = [makeDryPage("p0", "Uno"), makeDryPage("p1", "Dos")];
    await load(loader, pages, 1);

    // Hidratación streaming: una llamada por lote, con las notas del lote.
    expect(hydrated.sort()).toEqual(["p0", "p1"]);
    expect(manager.getAllCardsCount()).toBe(2);
    expect(loader.getCachedCards(pages, 1)?.length).toBe(2);
  });

  it("no marca como fresca una nota que sigue seca tras la hidratación", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager, () => { /* hidratación fallida */ });
    const pages = [makeDryPage("p0", "Uno")];

    await load(loader, pages, 1);

    expect(manager.getAllCardsCount()).toBe(0);
    expect(loader.isFresh(pages, 1)).toBe(false);
  });

  it("conserva los conteos de las notas fuera del mazo al escanear un subconjunto", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = makePages(3);

    await load(loader, pages, 1);
    expect(manager.getCardCounts().size).toBe(3);

    // Al elegir un mazo solo se reescanea su subconjunto de notas; los conteos
    // del resto debe conservarse para que sus mosaicos no bajen a 0.
    await new Promise<void>((resolve) => {
      loader.load([pages[0]], 1, {
        order: "new-first",
        allowedTitles: [pages[0].title],
        onDone: () => resolve(),
      });
    });

    expect(manager.getCardCounts().size).toBe(3);
    expect(manager.getCardStatsByPage().get("Nota 1")?.total).toBe(1);
  });

  it("descarta conteos de notas que ya no existen", async () => {
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);
    const pages = makePages(3);

    await load(loader, pages, 1);
    expect(manager.getCardCounts().size).toBe(3);

    // La nota 1 se borró del vault: el siguiente escaneo filtrado recibe la
    // lista viva y no debe conservar su conteo.
    await new Promise<void>((resolve) => {
      loader.load([pages[0]], 1, {
        order: "new-first",
        allowedTitles: [pages[0].title],
        existingTitles: [pages[0].title, pages[2].title],
        onDone: () => resolve(),
      });
    });

    expect(manager.getCardCounts().has("Nota 1")).toBe(false);
    expect(manager.getCardCounts().size).toBe(2);
  });

  it("el rescate incremental coincide con un escaneo completo tras editar notas", async () => {
    const pages = makePages(6);
    const epochs = new Map(pages.map((page) => [page.path, 1]));
    const version = {
      getStructural: () => 1,
      getPageVersion: (page: PageData) => epochs.get(page.path) ?? 0,
    };
    const manager = new FlashcardsManager();
    const loader = new FlashcardLoader(manager);

    await load(loader, pages, version);
    const baseline = manager.getAllCards().map((card) => card.id).sort();
    expect(baseline).toHaveLength(6);

    // Editar dos notas y quitar la tarjeta de una tercera: solo esas tres se
    // reescanean, pero el resultado debe ser idéntico al de un scan completo.
    pages[1].blocks[0].content = "Pregunta 1 editada #card";
    pages[2].blocks[0].content = "Solo texto, ya no es tarjeta";
    pages[4].blocks[0].content = "Pregunta 4 editada #card";
    epochs.set(pages[1].path, 2);
    epochs.set(pages[2].path, 2);
    epochs.set(pages[4].path, 2);

    const scanSpy = vi.spyOn(manager, "scanPages");
    await load(loader, pages, version);
    expect(scanSpy).toHaveBeenCalledTimes(3);
    const incremental = manager.getAllCards().map((card) => card.id).sort();

    const freshManager = new FlashcardsManager();
    await load(new FlashcardLoader(freshManager), pages, 99);
    const full = freshManager.getAllCards().map((card) => card.id).sort();

    expect(incremental).toEqual(full);
    expect(incremental).toHaveLength(5);
    expect(manager.getAllCardsCount()).toBe(full.length);
  });
});
