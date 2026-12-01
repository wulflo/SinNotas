// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { ImageOcclusionRegion } from "../types";
import {
  groupOcclusionRegions,
  occlusionGroupFrames,
  parseImageOcclusions,
  replaceImageOcclusionsInContent,
  saveBlockImageOcclusionsInContent,
  ungroupOcclusionRegions,
  updateImageOcclusionInContent,
} from "./image-occlusion";

const SOURCE = "assets/prueba.png";
const BASE = "![prueba](assets/prueba.png)";

const region = (x: number, y: number, hint = ""): ImageOcclusionRegion => ({
  source: SOURCE,
  x,
  y,
  width: 0.2,
  height: 0.2,
  shape: "rect",
  hint,
});

/** Guardar y volver a abrir: el contenido Markdown es el único estado. */
function saveAndReopen(regions: readonly ImageOcclusionRegion[]): ImageOcclusionRegion[] {
  return parseImageOcclusions(replaceImageOcclusionsInContent(BASE, regions));
}

describe("oclusiones: crear, agrupar, guardar, reabrir y desagrupar", () => {
  it("conserva dos regiones agrupadas tras guardar y reabrir, y las desagrupa en el segundo guardado", () => {
    const created = saveAndReopen([region(0.1, 0.15, "a"), region(0.5, 0.5, "b")]);
    expect(created).toHaveLength(2);
    expect(occlusionGroupFrames(created)).toEqual([]);

    const grouped = saveAndReopen(groupOcclusionRegions(created, [0, 1]));
    expect(grouped.map((item) => item.cId)).toEqual([1, 1]);
    expect(occlusionGroupFrames(grouped)).toHaveLength(1);

    const ungrouped = saveAndReopen(ungroupOcclusionRegions(grouped, [0, 1]));
    expect(ungrouped.map((item) => item.cId)).toEqual([undefined, undefined]);
    expect(occlusionGroupFrames(ungrouped)).toEqual([]);
    expect(ungrouped.map((item) => item.hint)).toEqual(["a", "b"]);
    expect(ungrouped.map((item) => [item.x, item.y])).toEqual([[0.1, 0.15], [0.5, 0.5]]);
  });

  it("respeta un cId ya existente al agrupar y no altera la geometría", () => {
    const withCids = saveAndReopen([{ ...region(0.2, 0.2), cId: 4 }, region(0.6, 0.6)]);
    const grouped = groupOcclusionRegions(withCids, [0, 1]);
    expect(grouped.map((item) => item.cId)).toEqual([4, 4]);
    const frame = occlusionGroupFrames(grouped)[0];
    expect(frame.cId).toBe(4);
    expect(frame.x).toBeCloseTo(0.2);
    expect(frame.y).toBeCloseTo(0.2);
    expect(frame.width).toBeCloseTo(0.6);
    expect(frame.height).toBeCloseTo(0.6);
  });
});

describe("errores al guardar/reabrir oclusiones", () => {
  it("descarta JSON malformed, no lista y regiones inválidas sin romper las válidas", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = parseImageOcclusions(`${BASE}\nimage-occlusions:: [{ malformed`);
    expect(bad).toEqual([]);

    const notList = parseImageOcclusions(`${BASE}\nimage-occlusions:: {"source":"x"}`);
    expect(notList).toEqual([]);

    const mixed = parseImageOcclusions(`${BASE}\nimage-occlusions:: ${JSON.stringify([
      region(0.1, 0.1),
      { ...region(0.2, 0.2), x: "no", width: Number.NaN },
      { ...region(0.3, 0.3), cId: 0 },
      { ...region(0.4, 0.4), cId: -2 },
      { ...region(0.5, 0.5), cId: 1001 },
    ])}`);
    // Un cId fuera de rango no invalida la región: se descarta el cId.
    expect(mixed).toHaveLength(4);
    expect(mixed.map((item) => item.cId)).toEqual([undefined, undefined, undefined, undefined]);
    expect(mixed[0].x).toBeCloseTo(0.1);
    error.mockRestore();
  });

  it("no escribe propiedad duplicada y conserva pistas con comillas y saltos", () => {
    const hint = 'zona "rara"\ncon salto';
    const content = replaceImageOcclusionsInContent(
      `${BASE}\nimage-occlusions:: [{"source":"vieja"}]`,
      [{ ...region(0.1, 0.1), hint }]
    );
    expect(content.match(/image-occlusions::/g)).toHaveLength(1);
    expect(parseImageOcclusions(content)[0].hint).toBe(hint);
  });

  it("una actualización sobre una región agrupada no pierde el cId de las demás", () => {
    const grouped = groupOcclusionRegions([region(0.1, 0.1, "a"), region(0.5, 0.5, "b")], [0, 1]);
    const content = replaceImageOcclusionsInContent(BASE, grouped);
    const updated = updateImageOcclusionInContent(
      content,
      grouped[0],
      { ...grouped[0], x: 0.15 }
    );
    const after = parseImageOcclusions(updated);
    expect(after).toHaveLength(2);
    expect(after[0].x).toBeCloseTo(0.15);
    expect(after.map((item) => item.cId)).toEqual([1, 1]);
  });
});

describe("guardado Markdown de oclusiones", () => {
  const block = (property = "image-occlusions:: []") =>
    `![prueba](assets/prueba.png)\nocclusion-mode:: hide-one\ncreated-at:: 2026-01-01\n${property}`;

  it("la imagen y las propiedades sobreviven a agrupar y desagrupar", () => {
    let content = saveBlockImageOcclusionsInContent(block(), SOURCE, [
      region(0.1, 0.15, "a"),
      region(0.5, 0.5, "b"),
    ]);
    expect(content).toContain("![prueba](assets/prueba.png)");
    expect(content).toContain("occlusion-mode:: hide-one");
    expect(content).toContain("created-at:: 2026-01-01");
    expect(content.match(/image-occlusions::/g)).toHaveLength(1);

    const grouped = groupOcclusionRegions(parseImageOcclusions(content), [0, 1]);
    content = saveBlockImageOcclusionsInContent(content, SOURCE, grouped);
    expect(parseImageOcclusions(content).map((item) => item.cId)).toEqual([1, 1]);
    expect(occlusionGroupFrames(parseImageOcclusions(content))).toHaveLength(1);

    const ungrouped = ungroupOcclusionRegions(parseImageOcclusions(content), [0, 1]);
    content = saveBlockImageOcclusionsInContent(content, SOURCE, ungrouped);
    expect(parseImageOcclusions(content).map((item) => item.cId)).toEqual([undefined, undefined]);
    expect(occlusionGroupFrames(parseImageOcclusions(content))).toEqual([]);
    expect(content).toContain("![prueba](assets/prueba.png)");
    expect(content).toContain("occlusion-mode:: hide-one");
    expect(content).toContain("created-at:: 2026-01-01");
    expect(content.match(/image-occlusions::/g)).toHaveLength(1);
  });

  it("repara una propiedad corrupta sin duplicarla ni borrar la imagen", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const content = saveBlockImageOcclusionsInContent(
      block("image-occlusions:: [{ malformed"),
      SOURCE,
      [region(0.2, 0.2, "a")]
    );
    expect(content.match(/image-occlusions::/g)).toHaveLength(1);
    expect(content).toContain("![prueba](assets/prueba.png)");
    expect(parseImageOcclusions(content)).toHaveLength(1);
    error.mockRestore();
  });

  it("conserva el texto junto a la imagen y las oclusiones de otra imagen", () => {
    const other = { ...region(0.1, 0.1), source: "assets/otra.png", cId: 9 };
    const content = saveBlockImageOcclusionsInContent(
      `![prueba](assets/prueba.png) nota junto a la imagen\nocclusion-mode:: hide-all\nimage-occlusions:: ${JSON.stringify([other])}`,
      SOURCE,
      [region(0.4, 0.4, "nueva")]
    );
    expect(content).toContain("![prueba](assets/prueba.png) nota junto a la imagen");
    expect(content).toContain("occlusion-mode:: hide-all");
    const parsed = parseImageOcclusions(content);
    expect(parsed).toHaveLength(2);
    expect(parsed.find((item) => item.source === other.source)?.cId).toBe(9);
    expect(parsed.find((item) => item.source === SOURCE)?.hint).toBe("nueva");
  });

  it("sin regiones quita la propiedad pero deja la imagen", () => {
    const content = saveBlockImageOcclusionsInContent(block(), SOURCE, []);
    expect(content).not.toContain("image-occlusions::");
    expect(content).toContain("![prueba](assets/prueba.png)");
    expect(content).toContain("occlusion-mode:: hide-one");
  });
});

describe("saveBlockImageOcclusionsInContent preserva el Markdown", () => {
  it("no reordena líneas, conserva prefijo de tarea, líneas vacías y CRLF", () => {
    const original = "TODO ![prueba](assets/prueba.png) nota\r\ncreated-at:: 2026-01-01\r\n\r\nimage-occlusions:: []\r\nocclusion-mode:: hide-all";
    const saved = saveBlockImageOcclusionsInContent(original, SOURCE, [region(0.1, 0.1, "a")]);
    const lines = saved.split("\r\n");
    expect(lines[0]).toBe("TODO ![prueba](assets/prueba.png) nota");
    expect(lines[1]).toBe("created-at:: 2026-01-01");
    expect(lines[2]).toBe("");
    expect(lines[3]).toMatch(/^image-occlusions:: \[/);
    expect(lines[4]).toBe("occlusion-mode:: hide-all");
    expect(saved).not.toContain("\n\nimage-occlusions");
    expect(parseImageOcclusions(saved)).toHaveLength(1);
  });

  it("elimina la propiedad vacía sin tocar el resto de líneas", () => {
    const original = "![prueba](assets/prueba.png)\n\nimage-occlusions:: [{\"source\":\"otra\"}]\ncreated-at:: 2026-01-01";
    const saved = saveBlockImageOcclusionsInContent(original, "assets/otra.png", []);
    expect(saved).toBe("![prueba](assets/prueba.png)\n\ncreated-at:: 2026-01-01");
  });
});
