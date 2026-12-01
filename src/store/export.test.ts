import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import { serializePageAsPlainText } from "./export";

function pageWithImage(text: string): PageData {
  return {
    id: "p",
    title: "Nota",
    path: "p.md",
    blocks: [
      {
        id: "img",
        type: "image",
        content: `assets/foto.png${text ? `\n${text}` : ""}`,
        imageAlt: "foto",
        children: [],
      },
    ],
    frontmatter: [],
    blockCount: 1,
    blocksLoaded: true,
  };
}

describe("exportar imagen con texto", () => {
  it("la exportación en texto conserva el texto junto a la imagen", () => {
    const output = serializePageAsPlainText(pageWithImage("Texto junto a la imagen"));
    expect(output).toContain("foto\nTexto junto a la imagen");
  });

  it("sin texto no añade líneas vacías", () => {
    const output = serializePageAsPlainText(pageWithImage(""));
    expect(output).toBe("Nota\n====\n\nfoto\n");
  });

  it("no exporta etiquetas #tag", () => {
    const page: PageData = {
      id: "p",
      title: "Nota",
      path: "p.md",
      blocks: [
        {
          id: "b",
          type: "text",
          content: "Texto con #card y #etiqueta-importante #card",
          children: [],
        },
      ],
      frontmatter: [],
      blockCount: 1,
      blocksLoaded: true,
    };
    expect(serializePageAsPlainText(page)).toMatch(/Texto con\s+y/);
    expect(serializePageAsPlainText(page)).not.toMatch(/#\w/);
  });
});
