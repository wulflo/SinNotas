// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  parseMobileNoteBlock,
  renderNoteBlockHtml,
  replaceMobileNoteBlockText,
} from "./note-block-render";
import type { PageData } from "../types";

const css = readFileSync(join(process.cwd(), "src/mobile/mobile.css"), "utf8");
const mobileApp = readFileSync(join(process.cwd(), "src/mobile/review-app.ts"), "utf8");
const pageBlocksApp = readFileSync(join(process.cwd(), "src/mobile/page-blocks.ts"), "utf8");
const pageEditorStart = mobileApp.indexOf('<div class="mobile-editor-scrim" data-page-sheet');
const pageEditorMarkup = mobileApp.slice(
  pageEditorStart,
  // Hasta el siguiente scrim, sin depender de qué hoja venga después.
  mobileApp.indexOf('<div class="mobile-editor-scrim"', pageEditorStart + 1)
);
const addBlockAfterBlock = pageBlocksApp.slice(
  pageBlocksApp.indexOf("export async function addBlockAfterBlock"),
  pageBlocksApp.indexOf("export function renderNoteBlockTree")
);

describe("editor de nota Mobile: preparación del bloque", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it("reconstruye el Markdown del textarea sin ensuciar la ruta de la imagen", () => {
    const parts = parseMobileNoteBlock({
      type: "image",
      imageAlt: "img_20261130_222742696",
      content: "assets/img_20261130_222742696.png\nTexto junto",
    });
    expect(parts.raw).toBe("![img_20261130_222742696](assets/img_20261130_222742696.png)\nTexto junto");
    expect(parts.image?.source).toBe("assets/img_20261130_222742696.png");
    expect(parts.image?.text).toBe("Texto junto");
  });

  it("no vuelve a envolver un raw que ya es Markdown de imagen", () => {
    const parts = parseMobileNoteBlock({
      type: "image",
      imageAlt: "foto",
      content: "![foto](assets/foto.png)\nTexto junto",
    });
    expect(parts.raw).toBe("![foto](assets/foto.png)\nTexto junto");
    expect(parts.image?.source).toBe("assets/foto.png");
  });

  it("oculta las propiedades del sistema pero las conserva en el raw", () => {
    const raw = "Anverso Hijos #card\ncreated-at:: 2026-12-01T01:28:43.868Z";
    const parts = parseMobileNoteBlock({ content: raw });
    expect(parts.visible).toBe("Anverso Hijos #card");
    expect(parts.raw).toContain("created-at::");
  });

  it("no muestra image-occlusions ni occlusion-mode junto a la imagen", () => {
    const properties = 'image-occlusions:: [{"source":"assets/foto.png","x":0.1}]\nocclusion-mode:: hide-all';
    const parts = parseMobileNoteBlock({
      type: "image",
      imageAlt: "foto",
      content: `![foto](assets/foto.png)\n${properties}`,
    });
    expect(parts.image?.source).toBe("assets/foto.png");
    expect(parts.image?.text).toBe("");
    expect(parts.raw).toContain("image-occlusions::");
  });

  it("conserva el texto de la imagen cuando no hay propiedades", () => {
    const parts = parseMobileNoteBlock({
      type: "image",
      imageAlt: "foto",
      content: "![foto](assets/foto.png)\nTexto junto",
    });
    expect(parts.image?.text).toBe("Texto junto");
  });


  it("actualiza texto visible sin borrar propiedades del bloque", () => {
    const block = { content: "TODO texto viejo\ncreated-at:: 2026-12-01\ncustom:: valor" };
    replaceMobileNoteBlockText(block, "TODO texto nuevo");
    expect(block.content).toBe("TODO texto nuevo\ncreated-at:: 2026-12-01\ncustom:: valor");
  });
});

describe("editor de nota Mobile: render del bloque", () => {
  beforeEach(() => {
    document.body.replaceChildren();
  });

  it("pinta chips, wikilinks y saltos de línea sin dejar propiedades visibles", () => {
    const parts = parseMobileNoteBlock({
      content: "Anverso Hijos #card\nVer [[Diarios]]\ncreated-at:: 2026-12-01",
    });
    const html = renderNoteBlockHtml(parts.visible);
    expect(html).toContain('<span class="editor-tag">#card</span>');
    expect(html).toContain('class="markdown-wikilink"');
    expect(html).toContain("<div>");
    expect(html).not.toContain("created-at::");
    expect(html).not.toContain("#card\n");
  });

  it("convierte una imagen inline en <img> con data-image-source y sin src fijo", () => {
    const html = renderNoteBlockHtml("Texto ![foto](assets/foto.png) junto");
    expect(html).toContain('<img class="mobile-page-image block-image-node"');
    expect(html).toContain('data-image-source="assets/foto.png"');
    expect(html).toContain('alt="foto"');
    expect(html).not.toContain("![foto](");
    expect(html).not.toMatch(/<img[^>]*\ssrc=/);
  });

  it("no trata un #fragmento dentro de código como etiqueta", () => {
    const html = renderNoteBlockHtml("Usa `.md#seccion` y #card");
    expect(html.match(/class="editor-tag"/g)).toHaveLength(1);
  });

  it("renderiza tablas en un contenedor desplazable en Mobile", () => {
    const html = renderNoteBlockHtml("| Nombre | Edad |\n| --- | ---: |\n| Ana | 30 |");
    expect(html).toContain('class="mobile-page-table-wrap"');
    expect(html).toContain('class="markdown-table"');
    expect(html).toContain('class="markdown-align-right"');
    expect(html).toContain(">Ana</td>");
  });

  it("renderiza consultas con enlaces a las notas encontradas", () => {
    const pages: PageData[] = [{
      id: "rust",
      title: "Rust Core",
      path: "pages/Rust Core.md",
      blocks: [{ id: "rust-intro", type: "text", content: "Motor Rust para notas", children: [], collapsed: false }],
    }];
    const html = renderNoteBlockHtml("{{query Motor}}", pages);
    expect(html).toContain('class="query-result-container"');
    expect(html).toContain('data-query-page-title="Rust Core"');
    expect(html).toContain("Motor Rust para notas");
  });
});

describe("editor de nota Mobile: estilos propios", () => {
  it("define chip, wikilink y preview de imagen sin depender de style.css", () => {
    expect(css).toMatch(/\.mobile-page-editor \.editor-tag\s*\{[^}]*--ls-accent/m);
    expect(css).toMatch(/\.mobile-page-editor \.markdown-wikilink\s*\{/m);
    expect(css).toMatch(/\.mobile-page-editor \.mobile-page-block-render mark:not\(\.cloze-revealed\)\s*\{[^}]*background:\s*color-mix/m);
    expect(css).toMatch(/\.mobile-page-editor \.mobile-page-block-render strong[\s\S]*?color:\s*color-mix/m);
    expect(css).toMatch(/\.mobile-page-editor \.block-image-preview-text\s*\{/m);
    expect(css).toMatch(/data-placeholder\]:empty::before/m);
    expect(css).toMatch(/\.mobile-page-editor \.mobile-page-table-wrap\s*\{/m);
    expect(css).toMatch(/\.mobile-page-editor \.query-result-container\s*\{/m);
  });

  it("muestra un solo título y no pide guardar o cancelar la nota", () => {
    expect(pageEditorMarkup).toContain('id="mobile-page-title" type="text"');
    expect(pageEditorMarkup).not.toContain("<h2");
    expect(pageEditorMarkup).not.toContain("data-page-format");
    expect(pageEditorMarkup).not.toContain('data-action="save-page-blocks"');
    expect(pageEditorMarkup).not.toContain('class="mobile-editor-actions"');
  });

  it("edita el título y los bullets sin caja de campo", () => {
    expect(css).toMatch(/#mobile-page-title:focus-visible\s*\{[^}]*border-color:\s*transparent/m);
    expect(css).toMatch(/\.mobile-shell \.mobile-page-editor \.mobile-page-block-input\s*\{[^}]*box-shadow:\s*none/m);
  });

  it("no pinta la guía de sangría en la lista raíz del editor", () => {
    const renderTree = pageBlocksApp.slice(
      pageBlocksApp.indexOf("export function renderNoteBlockTree")
    );
    expect(renderTree).toMatch(/list\.classList\.add\("blocks-tree"\)/);
    expect(renderTree).toMatch(/if \(depth > 0\) list\.classList\.add\("block-children"\)/);
    expect(renderTree).not.toMatch(/add\("blocks-tree", "block-children"\)/);
  });

  it("guarda los cambios del bullet mediante el debounce del vault", () => {
    expect(pageBlocksApp).toMatch(
      /textarea\.addEventListener\("input", \(\) => \{\s*replaceMobileNoteBlockText\(block, textarea\.value\);\s*h\.scheduleSavePage\(page\);/m
    );
  });

  it("preserva el scroll y evita el auto-scroll al enfocar un bullet tras Enter", () => {
    expect(addBlockAfterBlock).toMatch(
      /const scrollTop = container\.scrollTop;\s*h\.openPageEditor\(page\);\s*container\.scrollTop = scrollTop;/m
    );
    expect(pageBlocksApp).toMatch(/autoGrow\(\);\s*textarea\.focus\(\{ preventScroll: true \}\);/m);
  });

  it("reutiliza las dimensiones de imágenes cargadas al volver a renderizar el bullet", () => {
    expect(mobileApp).toMatch(
      /private readonly pageImageSizes = new Map<string, \{ width: number; height: number \}>\(\);/m
    );
    expect(pageBlocksApp).toMatch(/image\.width = knownSize\.width;\s*image\.height = knownSize\.height;/m);
  });
});
