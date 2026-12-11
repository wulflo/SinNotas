import { describe, expect, it } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  incomingLinksByTitle,
  outgoingLinkTitles,
  pageTags,
} from "./page-links";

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

describe("page-links", () => {
  it("extrae etiquetas visibles sin duplicados ni propiedades internas", () => {
    const tags = pageTags(
      page("A", ["#tema uno", "dos #tema y #rust", "card-s:: 2 #oculta", "#card tarjeta"])
    );
    expect(tags).toEqual(["tema", "rust"]);
  });

  it("respeta anidamiento y bloques hijos", () => {
    const parent = block("padre #a", [block("hijo #b")]);
    const note: PageData = {
      id: "p",
      title: "P",
      path: "p.md",
      blocks: [parent],
    };
    expect(pageTags(note)).toEqual(["a", "b"]);
  });

  it("lista enlaces salientes únicos y sin alias ni anclas", () => {
    const links = outgoingLinkTitles(
      page("A", ["ver [[Beta]] y [[Gamma|alias]]", "[[Beta#Sección]] y [[Delta]]"])
    );
    expect(links).toEqual(["Beta", "Gamma", "Delta"]);
  });

  it("construye el índice inverso por título normalizado", () => {
    const index = incomingLinksByTitle([
      page("A", ["[[Beta]]"]),
      page("B", ["[[beta]] y [[A]]"]),
    ]);
    expect(index.get("beta")?.sort()).toEqual(["A", "B"]);
    expect(index.get("a")).toEqual(["B"]);
  });
});
