// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  ALL_PAGES_COLUMN_IDS,
  ALL_PAGES_VIEW_STORAGE_KEY,
  defaultAllPagesViewConfig,
  normalizeAllPagesViewConfig,
  persistAllPagesViewConfig,
  readAllPagesViewConfig,
} from "./all-pages-view-config";

describe("all-pages-view-config", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("los defaults tienen las 6 columnas y un único orden", () => {
    const config = defaultAllPagesViewConfig();
    expect(config.columnOrder).toEqual([...ALL_PAGES_COLUMN_IDS]);
    expect(config.hidden).toEqual([]);
    expect(config.sort).toEqual(["updated-desc"]);
  });

  it("normaliza columnas duplicadas/desconocidas y anchos fuera de rango", () => {
    const config = normalizeAllPagesViewConfig({
      version: 1,
      columnOrder: ["title", "title", "falsa", "blocks"],
      hidden: ["kind", "kind", "nope"],
      widths: { title: 5, blocks: 99999, kind: "x" },
      sort: ["title-asc", "mala", "created-desc"],
    });
    expect(config.columnOrder).toEqual(["title", "blocks", "kind", "created", "updated", "actions"]);
    expect(config.hidden).toEqual(["kind"]);
    expect(config.widths.title).toBe(80);
    expect(config.widths.blocks).toBe(1200);
    expect(config.widths.kind).toBe(110);
    expect(config.sort).toEqual(["title-asc", "created-desc"]);
  });

  it("descarta versiones desconocidas y JSON roto", () => {
    expect(normalizeAllPagesViewConfig({ version: 99 }).sort).toEqual(["updated-desc"]);
    expect(normalizeAllPagesViewConfig(null).columnOrder).toEqual([...ALL_PAGES_COLUMN_IDS]);
  });

  it("migra las claves históricas una sola vez", () => {
    localStorage.setItem("sinnotas-all-pages-widths", JSON.stringify({ title: 420, fake: 9 }));
    localStorage.setItem("sinnotas-all-pages-sort", "title-desc");
    const config = readAllPagesViewConfig();
    expect(config.widths.title).toBe(420);
    expect(config.sort).toEqual(["title-desc"]);
    expect(localStorage.getItem(ALL_PAGES_VIEW_STORAGE_KEY)).toContain("title-desc");
  });

  it("round-trip por localStorage", () => {
    const config = defaultAllPagesViewConfig();
    config.hidden = ["blocks"];
    config.sort = ["title-asc", "updated-desc"];
    persistAllPagesViewConfig(config);
    expect(readAllPagesViewConfig()).toEqual(config);
  });
});
