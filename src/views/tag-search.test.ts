import { describe, expect, it } from "vitest";
import type { BlockNode, PageData } from "../types";
import type { VaultVersionView } from "../store/vault";
import { TagSearchIndex, TAG_RESULTS_LIMIT } from "./tag-search";

function block(content: string, children: BlockNode[] = []): BlockNode {
  return { id: `b-${content.slice(0, 6)}`, type: "text", content, children };
}

function page(title: string, contents: string[]): PageData {
  return {
    id: `p-${title}`,
    title,
    path: `pages/${title}.md`,
    blocks: contents.map((content) => block(content)),
  };
}

/** Vista de versiones mutable: los tests simulan ediciones por nota. */
function versionView(pages: PageData[]): VaultVersionView & {
  bump(page: PageData): void;
  restructure(): void;
} {
  let structural = 1;
  const epochs = new Map(pages.map((entry) => [entry.path, 1]));
  return {
    getStructural: () => structural,
    getPageVersion: (entry) => epochs.get(entry.path) ?? 0,
    bump(entry) {
      epochs.set(entry.path, (epochs.get(entry.path) ?? 0) + 1);
    },
    restructure() {
      structural += 1;
    },
  };
}

describe("TagSearchIndex", () => {
  it("cuenta notas por etiqueta, sin duplicar dentro de la misma nota", () => {
    const pages = [
      page("A", ["#Rust y #rust otra vez", "texto #rust-core"]),
      page("B", ["#rust en b"]),
      page("C", ["sin etiquetas"]),
    ];
    const index = new TagSearchIndex();
    index.update(pages, versionView(pages));

    const matches = index.search("rust");
    expect(matches).toEqual([
      { tag: "Rust", count: 2 },
      { tag: "rust-core", count: 1 },
    ]);
  });

  it("ordena exacta, prefijo y resto; desempata por frecuencia y nombre", () => {
    const pages = [
      page("A", ["#motor #motor-rust #rust"]),
      page("B", ["#motor-rust"]),
      page("C", ["#rust"]),
    ];
    const index = new TagSearchIndex();
    index.update(pages, versionView(pages));

    expect(index.search("rust").map((entry) => entry.tag)).toEqual([
      "rust",
      "motor-rust",
    ]);
    expect(index.search("motor").map((entry) => entry.tag)).toEqual([
      "motor",
      "motor-rust",
    ]);
  });

  it("ignora mayúsculas y acentos, y acepta la consulta con #", () => {
    const pages = [page("A", ["#Café #diseño"])];
    const index = new TagSearchIndex();
    index.update(pages, versionView(pages));

    expect(index.search("cafe").map((entry) => entry.tag)).toEqual(["Café"]);
    expect(index.search("#dise").map((entry) => entry.tag)).toEqual(["diseño"]);
    expect(index.search("#")).toEqual([]);
    expect(index.search("   ")).toEqual([]);
  });

  it("respeta el límite de filas", () => {
    const pages = [page("A", ["#a1 #a2 #a3 #a4 #a5 #a6 #a7 #a8 #a9 #a10"])];
    const index = new TagSearchIndex();
    index.update(pages, versionView(pages));

    expect(index.search("a")).toHaveLength(TAG_RESULTS_LIMIT);
    expect(index.search("a", 3)).toHaveLength(3);
    expect(index.search("a", 0)).toEqual([]);
  });

  it("solo reindexa la nota cuyo epoch cambió", () => {
    const first = page("A", ["#vieja"]);
    const second = page("B", ["#otra"]);
    const pages = [first, second];
    const versions = versionView(pages);
    const index = new TagSearchIndex();
    index.update(pages, versions);
    expect(index.search("vieja").map((entry) => entry.tag)).toEqual(["vieja"]);

    first.blocks = [block("#nueva")];
    versions.bump(first);
    index.update(pages, versions);

    expect(index.search("vieja")).toEqual([]);
    expect(index.search("nueva").map((entry) => entry.tag)).toEqual(["nueva"]);
    // La nota no tocada conserva su etiqueta.
    expect(index.search("otra").map((entry) => entry.tag)).toEqual(["otra"]);
  });

  it("descarta notas borradas y se reconstruye al cambiar la estructura", () => {
    const first = page("A", ["#a"]);
    const second = page("B", ["#b"]);
    const versions = versionView([first, second]);
    const index = new TagSearchIndex();
    index.update([first, second], versions);
    expect(index.search("b")).toHaveLength(1);

    index.update([first], versions);
    expect(index.search("b")).toEqual([]);

    // Bóveda reemplazada: la misma vista estructural invalida todo.
    const replacement = page("C", ["#c"]);
    versions.restructure();
    index.update([replacement], versions);
    expect(index.search("a")).toEqual([]);
    expect(index.search("c").map((entry) => entry.tag)).toEqual(["c"]);
  });
});
