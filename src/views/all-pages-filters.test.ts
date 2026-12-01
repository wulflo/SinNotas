import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import { applyAllPagesQuickFilters, pageBlockCount } from "./all-pages-filters";

const NOW = Date.parse("2026-11-30T12:00:00.000Z");
const DAY = 86_400_000;

const page = (overrides: Partial<PageData> = {}): PageData => ({
  id: "p", title: "Nota", path: "p.md", blocks: [], ...overrides,
});

describe("applyAllPagesQuickFilters", () => {
  it("sin filtros devuelve todas las páginas", () => {
    const pages = [page(), page({ id: "q", title: "Otra" })];
    expect(applyAllPagesQuickFilters(pages, [], () => null, NOW)).toEqual(pages);
  });

  it("combina los filtros activos con AND", () => {
    const pages = [
      page({ id: "a", isJournal: true, pinned: true, createdAtMs: NOW - DAY }),
      page({ id: "b", isJournal: true, pinned: false, createdAtMs: NOW - DAY }),
      page({ id: "c", isJournal: false, pinned: true, createdAtMs: NOW - DAY }),
    ];
    const result = applyAllPagesQuickFilters(
      pages, ["journals", "pinned"], () => null, NOW
    );
    expect(result.map((item) => item.id)).toEqual(["a"]);
  });

  it("filtra por fecha de creación y descarta fechas desconocidas", () => {
    const pages = [
      page({ id: "recent", createdAtMs: NOW - 2 * DAY }),
      page({ id: "old", createdAtMs: NOW - 30 * DAY }),
      page({ id: "unknown" }),
    ];
    const result = applyAllPagesQuickFilters(
      pages, ["created-7d"], (item) => item.createdAtMs ?? null, NOW
    );
    expect(result.map((item) => item.id)).toEqual(["recent"]);
  });

  it("with-blocks usa el conteo de Rust cuando los bloques no están cargados", () => {
    expect(pageBlockCount(page({
      blocksLoaded: false,
      blockCount: 5,
    }))).toBe(5);
    const pages = [
      page({ id: "loaded", blocks: [{ id: "b", type: "text", content: "x", children: [] }] }),
      page({ id: "lazy", blocksLoaded: false, blockCount: 3 }),
      page({ id: "empty" }),
    ];
    expect(applyAllPagesQuickFilters(pages, ["with-blocks"], () => null, NOW)
      .map((item) => item.id)).toEqual(["loaded", "lazy"]);
  });
});
