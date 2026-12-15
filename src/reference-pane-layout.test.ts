import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (relative: string): string =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8").replace(
    /\r\n/g,
    "\n"
  );
const css = read("../src/style.css");
const html = read("../index.html");
const source = read("../src/desktop.ts");
const referenceBlocksSource = read("../src/views/reference-blocks.ts");
const referencePaneSource = read("../src/views/reference-pane.ts");

describe("panel de referencias", () => {
  it("un solo botón de referencias, con flecha", () => {
    expect(html).toContain('id="btn-split-view"');
    expect(html).not.toContain('id="btn-graph-neighborhood"');
    expect(html).toMatch(
      /id="btn-split-view"[\s\S]{0,420}<path d="M5 12h14"><\/path>/
    );
    expect(source).not.toContain("btnGraphNeighborhood");
  });

  it("ancho ajustable por arrastre y teclado, con el ancho recordado", () => {
    expect(html).toMatch(/id="reference-pane-resizer"[^>]*role="separator"/);
    expect(html).toMatch(/id="reference-pane-resizer"[^>]*hidden/);
    expect(html).toMatch(/id="reference-pane-resizer"[^>]*draggable="false"/);
    expect(css).toMatch(/\.reference-pane-resizer\s*\{[^}]*cursor:\s*col-resize|\.reference-pane-resizer-hit\s*\{[^}]*cursor:\s*col-resize/m);
    expect(css).toMatch(/\.reference-pane-resizer-hit\s*\{[^}]*user-select:\s*none/m);
    expect(css).toMatch(/\.reference-pane\s*\{[^}]*border-left:\s*0/m);
    expect(css).toMatch(/\.reference-pane\s*\{[^}]*flex:\s*0 0 var\(--reference-pane-width/m);
    expect(source).toContain('"sinnotas-reference-pane-width"');
    expect(referencePaneSource).toMatch(/resizer\.hidden = false/);
    expect(referencePaneSource).toMatch(/resizer\.hidden = true/);
    expect(source).toContain('document.addEventListener("selectstart", blockNativeSelection, true)');
    expect(source).toContain('document.removeEventListener("selectstart", blockNativeSelection, true)');
    expect(source).toMatch(
      /event\.key === "ArrowLeft" \|\| event\.key === "ArrowRight"/
    );
  });

  it("en modo apilado el panel va después de la nota y el scroll no lo recorta", () => {
    expect(css).toMatch(
      /@media \(max-width: 960px\)[\s\S]*?\.reference-pane\s*\{[^}]*margin:\s*24px 0 0/m
    );
    expect(css).toMatch(
      /@media \(max-width: 960px\)[\s\S]*?\.reference-pane\s*\{[^}]*border-top:\s*1px solid/m
    );
    expect(css).toMatch(
      /@media \(max-width: 960px\)[\s\S]*?justify-content:\s*flex-start/m
    );
    expect(css).toMatch(
      /@media \(max-width: 960px\)[\s\S]*?\.reference-pane-resizer\s*\{\s*display:\s*none/m
    );
    // Ya no se adelanta a la nota en el flujo apilado.
    expect(css).not.toMatch(
      /@media \(max-width: 960px\)[\s\S]*?\.reference-pane\s*\{[^}]*order:\s*-1/m
    );
  });

  it("el grafo se pliega y se vuelve a mostrar desde su cabecera", () => {
    expect(html).toContain('id="btn-toggle-reference-graph"');
    expect(html).not.toContain('id="btn-close-reference-graph"');
    expect(html).toMatch(/id="btn-toggle-reference-graph"[^>]*aria-expanded="true"/);
    expect(css).toMatch(
      /\.reference-pane-graph\.is-collapsed canvas\s*\{\s*display:\s*none/m
    );
    expect(referencePaneSource).toContain('graphSection.classList.toggle("is-collapsed")');
    expect(referencePaneSource).toMatch(
      /graphToggle\.setAttribute\("aria-expanded", String\(!collapsed\)\)/
    );
  });

  it("el lienzo del grafo mide el alto restante y no lleva caja ni borde inferior", () => {
    expect(html).toContain('class="reference-pane-graph-body"');
    expect(css).toMatch(
      /\.reference-pane-graph-body\s*\{[^}]*flex:\s*1 1 auto[^}]*min-height:\s*0/m
    );
    expect(css).toMatch(/\.reference-pane-graph\s*\{[^}]*border:\s*0/m);
    expect(css).not.toMatch(/\.reference-pane-graph\s*\{[^}]*border-bottom/m);
    expect(css).toMatch(/\.reference-pane-graph canvas\s*\{[^}]*border-radius:\s*10px/m);
    expect(css).toMatch(/\.reference-pane-graph-header\s*\{[^}]*text-transform:\s*uppercase/m);
  });

  it("las ranuras crecen con su contenido y comparten un solo scroll", () => {
    expect(css).toMatch(/\.reference-slot\s*\{[^}]*flex:\s*0 0 auto/m);
    expect(css).toMatch(/\.reference-slot\s*\{[^}]*overflow:\s*visible/m);
    expect(css).toMatch(/\.reference-slot-body\s*\{[^}]*overflow:\s*visible/m);
    expect(css).toMatch(/\.reference-slots\s*\{[^}]*overflow-y:\s*auto/m);
  });

  it("el bloque de referencia se edita en el panel con el modelo del editor", () => {
    expect(referenceBlocksSource).toContain("mountReferenceBlockEditor");
    expect(referenceBlocksSource).toMatch(
      /setVisibleBlockContent\(node, serializeEditorContent\(content\)\)/
    );
    expect(referenceBlocksSource).toMatch(/host\.scheduleSave\(page\)/);
    expect(referenceBlocksSource).toMatch(/splitBlock\(page\.blocks, node\.id, getCaretOffset\(editor\)\)/);
    expect(referenceBlocksSource).toMatch(/indentBlock\(page\.blocks, node\.id\)/);
    expect(referenceBlocksSource).toMatch(/deleteOrMergeBlock\(page\.blocks, node\.id\)/);
    expect(referenceBlocksSource).toMatch(/content\.innerHTML = sanitizeHtml\(/);
    expect(referenceBlocksSource).not.toContain("reference-block-editor");
    expect(referenceBlocksSource).not.toContain("reference-slot-edit");
    expect(referenceBlocksSource).not.toContain("createReferenceExpandButton");
    expect(css).not.toMatch(/\.reference-slot\.is-expanded/);
  });
});
