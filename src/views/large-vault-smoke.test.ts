// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({ tauri: false }));
const invokeMock = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  isTauri: () => runtime.tauri,
}));

import type { BlockNode, PageData } from "../types";
import { ContentSearchIndex } from "../store/content-search";
import { VaultStore, type VaultVersionView } from "../store/vault";
import { exportPagesAsPlainText } from "../services/page-export";
import {
  CARD_INDEX_SCHEMA_VERSION,
  CARD_INDEX_STORAGE_KEY,
  cardId,
  serializeCardIndex,
  type CardIndexEntry,
} from "./flashcard-index-contract";
import { entriesFromPage, FlashcardIndexStore } from "../store/flashcard-index-store";
import { filterAllPages } from "./all-pages";
import { FlashcardsManager } from "./flashcards-manager";
import { listNumberingLabels } from "./list-numbering";
import {
  insertTemplateTree,
  isTemplatePage,
  listTemplatePages,
  setTemplateCollection,
  templateCollectionTree,
} from "./templates";
import { TagSearchIndex } from "./tag-search";

/**
 * Arnés de bóveda grande: sintetiza 5.000 notas y hace humo de las rutas
 * sensibles a escala (índice derivado, omnibar, filtros, manager, plantillas,
 * exportación por lotes, numeración).
 *
 * - Por defecto: 4 tarjetas por nota (20.000 tarjetas), rápido en CI.
 * - Estrés: `SINNOTAS_PERF_STRESS=1` simula 200 tarjetas por nota
 *   (1.000.000 de tarjetas) sobre el índice derivado, que es la
 *   representación escalable (entradas por bloque + `card_count`).
 *
 * Los presupuestos son generosos a propósito: detectan comportamiento
 * cuadrático, no son benchmarks (esos son los tests `SINNOTAS_PERF_*`).
 */

const NOTE_COUNT = 5000;
const STRESS = process.env.SINNOTAS_PERF_STRESS === "1";
/** Tarjetas por nota: 200 en estrés (1 M en total), 4 en la suite normal. */
const CARDS_PER_NOTE = STRESS ? 200 : 4;
/** Presupuesto anti-cuadrático, no benchmark. */
const BUDGET_MS = 20_000;

function measure<T>(run: () => T): { value: T; elapsed: number } {
  const start = performance.now();
  const value = run();
  return { value, elapsed: performance.now() - start };
}

function deletionBlock(note: number, blockIndex: number, deletions: number): BlockNode {
  const holes = Array.from({ length: deletions }, (_, index) => `{{h${index}}}`).join(" ");
  return {
    id: `b-${note}-${blockIndex}`,
    type: "text",
    content: `Nota ${note} bloque ${blockIndex} con ${holes} y #tema${note % 50}`,
    children: [],
    collapsed: false,
  };
}

/** Bóveda sintética determinista: cada nota produce exactamente CARDS_PER_NOTE tarjetas. */
function syntheticVault(): PageData[] {
  const blocksPerNote = Math.min(20, CARDS_PER_NOTE);
  const deletionsPerBlock = Math.ceil(CARDS_PER_NOTE / blocksPerNote);
  return Array.from({ length: NOTE_COUNT }, (_, index) => {
    const note = index + 1;
    return {
      id: `p-${note}`,
      title: `Nota ${note}`,
      path: `notes/Nota ${note}.md`,
      frontmatter: [],
      blocks: Array.from({ length: blocksPerNote }, (_, blockIndex) =>
        deletionBlock(note, blockIndex, deletionsPerBlock)
      ),
    };
  });
}

/** Vista de versiones mínima para los índices incrementales. */
function versionView(pages: readonly PageData[]): VaultVersionView {
  return {
    getStructural: () => pages.length,
    getPageVersion: () => 1,
  } as unknown as VaultVersionView;
}

describe("bóveda grande: humo a escala", () => {
  beforeEach(() => {
    localStorage.clear();
    invokeMock.mockReset();
    runtime.tauri = false;
  });

  it("el índice derivado cuenta las tarjetas de 5.000 notas", () => {
    const pages = syntheticVault();
    const { value: entries, elapsed } = measure(() => pages.flatMap((page) => entriesFromPage(page)));
    const totalCards = entries.reduce((sum, entry) => sum + entry.card_count, 0);
    expect(entries.length).toBe(NOTE_COUNT * Math.min(20, CARDS_PER_NOTE));
    expect(totalCards).toBe(NOTE_COUNT * CARDS_PER_NOTE);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("las consultas del índice devuelven ventanas acotadas", () => {
    const pages = syntheticVault();
    const entries: Record<string, CardIndexEntry> = {};
    for (const page of pages) {
      for (const entry of entriesFromPage(page)) {
        entries[cardId(page.path, entry.block_id)] = entry;
      }
    }
    localStorage.setItem(
      CARD_INDEX_STORAGE_KEY,
      serializeCardIndex({
        schema_version: CARD_INDEX_SCHEMA_VERSION,
        vault_fingerprint: 0,
        entries,
      })
    );
    const store = new FlashcardIndexStore();
    store.load();
    const { value, elapsed } = measure(() =>
      store.query({ deck_id: null, due_before: null, limit: 50, offset: 0, order: "due" })
    );
    expect(value.ids).toHaveLength(50);
    expect(value.total).toBe(Object.keys(entries).length);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("la búsqueda de contenido de la omnibar responde acotada", () => {
    const pages = syntheticVault();
    const index = new ContentSearchIndex();
    index.update(pages, 1);
    const { value, elapsed } = measure(() => index.search("nota", 25));
    expect(value.length).toBeLessThanOrEqual(25);
    expect(value.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("el índice de etiquetas de la omnibar responde acotado", () => {
    const pages = syntheticVault();
    const index = new TagSearchIndex();
    index.update(pages, versionView(pages));
    const { value, elapsed } = measure(() => index.search("tema", 8));
    expect(value.length).toBeLessThanOrEqual(8);
    expect(value.length).toBeGreaterThan(0);
    expect(value[0].count).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("el filtro de Todas las páginas recorre 5.000 notas", () => {
    const pages = syntheticVault();
    const displayTitle = (page: PageData): string => page.title;
    expect(filterAllPages(pages, "", displayTitle)).toHaveLength(NOTE_COUNT);
    const { value, elapsed } = measure(() => filterAllPages(pages, "nota 4999", displayTitle));
    expect(value.map((page) => page.title)).toEqual(["Nota 4999"]);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it.skipIf(STRESS)("el manager escanea 5.000 notas y 20.000 tarjetas", () => {
    const manager = new FlashcardsManager();
    const { value, elapsed } = measure(() => manager.scanVault(syntheticVault(), "new-first"));
    expect(value).toHaveLength(NOTE_COUNT * CARDS_PER_NOTE);
    expect(manager.getUniqueDueCount()).toBe(NOTE_COUNT * CARDS_PER_NOTE);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("las plantillas se agrupan por colección a escala", () => {
    const pages = syntheticVault()
      .slice(0, 300)
      .map((page, index) => {
        const template: PageData = { ...page, path: `templates/${page.title}.md` };
        setTemplateCollection(template, `C${index % 20}/S${index % 3}`);
        return template;
      });
    const { value: tree, elapsed } = measure(() => templateCollectionTree(pages));
    expect(tree.filter((node) => node.depth === 0)).toHaveLength(20);
    expect(tree.every((node) => node.total > 0)).toBe(true);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("convierte y desconvierte una nota entre 5.000", async () => {
    localStorage.setItem("sinnotas-vault-v4", JSON.stringify(syntheticVault()));
    const vault = new VaultStore();
    expect(vault.getPages()).toHaveLength(NOTE_COUNT);
    const target = vault.getPages()[2500];

    await vault.movePageToDirectory(target.id, "templates");
    const asTemplate = vault.getPages().find((page) => page.id === target.id)!;
    expect(isTemplatePage(asTemplate)).toBe(true);
    expect(asTemplate.path.startsWith("templates/")).toBe(true);
    expect(listTemplatePages(vault.getPages())).toHaveLength(1);

    await vault.movePageToDirectory(target.id, "");
    const back = vault.getPages().find((page) => page.id === target.id)!;
    expect(isTemplatePage(back)).toBe(false);
    expect(listTemplatePages(vault.getPages())).toHaveLength(0);
  });

  it("inserta una plantilla en una nota de miles de bloques", () => {
    const tree = Array.from({ length: NOTE_COUNT }, (_, index) =>
      deletionBlock(1, index, 1)
    );
    const target = tree[2500].id;
    const template: BlockNode[] = [
      {
        id: "t-1",
        type: "text",
        content: "Raíz de plantilla",
        children: [
          { id: "t-2", type: "text", content: "Hijo", children: [{ id: "t-3", type: "text", content: "Nieto", children: [] }] },
        ],
        collapsed: false,
      },
    ];
    const { value, elapsed } = measure(() => insertTemplateTree(tree, target, template));
    expect(value).not.toBeNull();
    expect(value!.blocks).toHaveLength(NOTE_COUNT + 1);
    const inserted = value!.blocks[2501];
    expect(inserted.content).toBe("Raíz de plantilla");
    expect(inserted.children[0].children[0].content).toBe("Nieto");
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("numera 5.000 bloques en una pasada", () => {
    const tree = Array.from({ length: NOTE_COUNT }, (_, index) =>
      deletionBlock(1, index, 1)
    );
    const { value, elapsed } = measure(() => listNumberingLabels(tree));
    expect(value.size).toBe(NOTE_COUNT);
    expect(value.get("b-1-0")).toBe("1");
    expect(value.get("b-1-1")).toBe("2");
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });

  it("exporta 5.000 notas por lotes sin acumular páginas", async () => {
    const pages = syntheticVault();
    const loadPage = vi.fn(async (page: PageData) => page);
    const yieldControl = vi.fn(async () => {});
    const download = vi.fn();
    const progress: Array<[number, number]> = [];
    const start = performance.now();
    await exportPagesAsPlainText(
      pages,
      {
        download,
        notify: vi.fn(),
        loadPage,
        yieldControl,
        onProgress: (done, total) => progress.push([done, total]),
      },
      { batchSize: 20 }
    );
    const elapsed = performance.now() - start;
    expect(loadPage).toHaveBeenCalledTimes(NOTE_COUNT);
    expect(yieldControl).toHaveBeenCalledTimes(NOTE_COUNT / 20 - 1);
    expect(download).toHaveBeenCalledTimes(1);
    expect(progress[progress.length - 1]).toEqual([NOTE_COUNT, NOTE_COUNT]);
    expect(elapsed).toBeLessThan(BUDGET_MS);
  });
});
