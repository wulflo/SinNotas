import { describe, expect, it } from "vitest";
import {
  buildAttachmentMarkdown,
  isInlineImageSource,
  parseImageAttachment,
  resolveEditedAttachment,
  shouldRevealAttachment,
} from "./image-attachment";

describe("image-attachment", () => {
  it("revela la ruta real y la conserva al parsear", () => {
    const markdown = buildAttachmentMarkdown({
      source: "assets/foto.png",
      alt: "foto",
      text: "texto debajo",
    });
    expect(markdown).toBe("![foto](assets/foto.png)\ntexto debajo");
    expect(parseImageAttachment(markdown)).toEqual({
      source: "assets/foto.png",
      alt: "foto",
      text: "texto debajo",
    });
  });

  it("parsea texto en la misma línea del Markdown sin perder la imagen", () => {
    expect(parseImageAttachment("![foto](assets/foto.png) texto junto a la imagen")).toEqual({
      source: "assets/foto.png",
      alt: "foto",
      text: "texto junto a la imagen",
    });
    expect(
      resolveEditedAttachment("![foto](assets/foto.png) texto")
    ).toEqual({
      kind: "image",
      attachment: { source: "assets/foto.png", alt: "foto", text: "texto" },
    });
  });

  it("combina texto en la misma línea con líneas continuadas", () => {
    expect(parseImageAttachment("![foto](assets/foto.png) primera\nsegunda")).toEqual({
      source: "assets/foto.png",
      alt: "foto",
      text: "primera\nsegunda",
    });
  });

  it("no revela un link falso para data: (modo web)", () => {
    const source = "data:image/png;base64,AAAA";
    expect(isInlineImageSource(source)).toBe(true);
    expect(shouldRevealAttachment(source)).toBe(false);
  });

  it("al borrar el attachment convierte el bloque en texto", () => {
    expect(resolveEditedAttachment("solo texto")).toEqual({ kind: "text", text: "solo texto" });
    expect(resolveEditedAttachment("![foto](assets/foto.png)")).toEqual({
      kind: "image",
      attachment: { source: "assets/foto.png", alt: "foto", text: "" },
    });
  });

  it("acepta data:image en el parseo (pero no se muestra en el editor)", () => {
    const parsed = parseImageAttachment("![foto](data:image/png;base64,AAAA)");
    expect(parsed?.source).toBe("data:image/png;base64,AAAA");
  });
});
