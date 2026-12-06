import { describe, expect, it } from "vitest";
import type { Flashcard, PageData } from "../types";
import {
  loadFlashcardsFromIndex,
  parseIndexedCardId,
  type CardScanner,
  type FlashcardIndexSource,
} from "./flashcard-index-loader";
import type { RepetitionQuery } from "./flashcard-index-contract";

function page(path: string): PageData {
  return {
    id: `p-${path}`,
    title: path,
    path,
    frontmatter: [],
    blocks: [],
    blockCount: 0,
    blocksLoaded: true,
    updatedAt: "2026-11-30 00:00",
    updatedAtMs: 0,
    revisions: [],
  };
}

function card(id: string, blockId: string): Flashcard {
  return {
    id,
    pageTitle: "Nota",
    blockId,
    cardType: "basic",
    question: "P",
    answer: "R",
    fsrs: {
      stability: 1,
      difficulty: 5,
      reps: 0,
      lapses: 0,
      lastReviewDate: "",
      state: 0,
    },
    lastIntervalDays: 0,
    easeFactor: 2.5,
  };
}

describe("carga de la cola desde el índice", () => {
  it("parsea IDs derivados sin confundir `::` del título", () => {
    expect(parseIndexedCardId("ci-pages/A::B.md::b-1")).toEqual({
      pagePath: "pages/A::B.md",
      blockId: "b-1",
    });
    expect(parseIndexedCardId("fc-basic-p1-b1")).toBeNull();
  });

  it("escanea solo las notas de la ventana y entrega tarjetas al manager", async () => {
    const pages = [page("pages/a.md"), page("pages/b.md"), page("pages/c.md")];
    const queries: RepetitionQuery[] = [];
    const source: FlashcardIndexSource = {
      getPages: () => pages,
      queryFlashcardIds: (query) => {
        queries.push(query);
        return {
          ids: ["ci-pages/a.md::b-1", "ci-pages/b.md::b-2"],
          total: 2,
          offset: 0,
        };
      },
    };
    const scanned: string[][] = [];
    const loaded: Flashcard[][] = [];
    const manager: CardScanner = {
      scanPages: (only) => {
        scanned.push(only.map((item) => item.path));
        if (only[0]?.path === "pages/a.md") return [card("a", "b-1")];
        if (only[0]?.path === "pages/b.md") return [card("b", "b-2")];
        return [];
      },
      setDetectedCards: (detected) => loaded.push(detected),
    };

    const ok = await loadFlashcardsFromIndex(source, manager, ["Nota"], "new-first");
    expect(ok).not.toBeNull();
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({ due_before: null, order: "due", offset: 0 });
    expect(scanned).toEqual([["pages/a.md"], ["pages/b.md"]]);
    expect(loaded[0].map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("escanea cada nota una vez aunque la ventana incluya varios bloques", async () => {
    const pages = [page("pages/a.md")];
    const source: FlashcardIndexSource = {
      getPages: () => pages,
      queryFlashcardIds: () => ({
        ids: [
          "ci-pages/a.md::b-1",
          "ci-pages/a.md::b-2",
          "ci-pages/a.md::b-3",
        ],
        total: 3,
        offset: 0,
      }),
    };
    const loaded: Flashcard[][] = [];
    let scanCount = 0;
    const manager: CardScanner = {
      scanPages: () => {
        scanCount += 1;
        return [
          card("a", "b-1"),
          card("b", "b-2"),
          card("c", "b-3"),
        ];
      },
      setDetectedCards: (detected) => loaded.push(detected),
    };

    await loadFlashcardsFromIndex(source, manager, ["Nota"], "new-first");

    expect(scanCount).toBe(1);
    expect(loaded[0].map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("entrega todas las tarjetas de un bloque con oclusiones agrupadas", async () => {
    const pages = [page("pages/a.md")];
    const source: FlashcardIndexSource = {
      getPages: () => pages,
      queryFlashcardIds: () => ({
        ids: ["ci-pages/a.md::b-1"],
        total: 1,
        offset: 0,
      }),
    };
    const loaded: Flashcard[][] = [];
    const manager: CardScanner = {
      scanPages: () => [
        card("oclusion-c1", "b-1"),
        card("oclusion-c2", "b-1"),
      ],
      setDetectedCards: (detected) => loaded.push(detected),
    };

    const ok = await loadFlashcardsFromIndex(source, manager, ["Nota"], "new-first");
    expect(ok).not.toBeNull();
    expect(loaded[0].map((item) => item.id)).toEqual(["oclusion-c1", "oclusion-c2"]);
  });

  it("devuelve false si el índice está vacío para usar el fallback", async () => {
    const source: FlashcardIndexSource = {
      getPages: () => [page("pages/a.md")],
      queryFlashcardIds: () => ({ ids: [], total: 0, offset: 0 }),
    };
    const manager: CardScanner = {
      scanPages: () => [],
      setDetectedCards: () => {},
    };
    expect(await loadFlashcardsFromIndex(source, manager, [], "new-first")).toBeNull();
  });

  it("hidrata las notas secas antes de escanear la ventana", async () => {
    const pages = [{ ...page("pages/a.md"), blocksLoaded: false }];
    const source: FlashcardIndexSource = {
      getPages: () => pages,
      queryFlashcardIds: () => ({ ids: ["ci-pages/a.md::b-1"], total: 1, offset: 0 }),
    };
    const hydrated: string[][] = [];
    const loaded: Flashcard[][] = [];
    const manager: CardScanner = {
      scanPages: (only) =>
        only.every((item) => item.blocksLoaded !== false) ? [card("a", "b-1")] : [],
      setDetectedCards: (detected) => loaded.push(detected),
    };

    const ok = await loadFlashcardsFromIndex(
      source,
      manager,
      [],
      "new-first",
      undefined,
      () => true,
      async (chunk) => {
        hydrated.push(chunk.map((item) => item.path));
        for (const item of chunk) item.blocksLoaded = true;
      }
    );

    expect(hydrated).toEqual([["pages/a.md"]]);
    expect(ok).not.toBeNull();
    expect(loaded[0].map((item) => item.id)).toEqual(["a"]);
  });

  it("devuelve null si una nota sigue seca tras hidratar", async () => {
    const pages = [{ ...page("pages/a.md"), blocksLoaded: false }];
    const source: FlashcardIndexSource = {
      getPages: () => pages,
      queryFlashcardIds: () => ({ ids: ["ci-pages/a.md::b-1"], total: 1, offset: 0 }),
    };
    const manager: CardScanner = {
      scanPages: () => [card("a", "b-1")],
      setDetectedCards: () => {},
    };

    expect(
      await loadFlashcardsFromIndex(
        source,
        manager,
        [],
        "new-first",
        undefined,
        () => true,
        () => {}
      )
    ).toBeNull();
  });
});
