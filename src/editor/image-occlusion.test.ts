// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  appendOcclusionMasks,
  clampImageOcclusionRegion,
  occlusionFitScale,
  occlusionRegionsMatch,
  parseImageOcclusions,
  updateImageOcclusionInContent,
} from "./image-occlusion";
import type { ImageOcclusionRegion } from "../types";

const first: ImageOcclusionRegion = {
  source: "assets/anatomia.png",
  x: 0.1,
  y: 0.2,
  width: 0.3,
  height: 0.4,
  color: "#4ade80",
};

const second: ImageOcclusionRegion = {
  source: "assets/anatomia.png",
  x: 0.55,
  y: 0.15,
  width: 0.2,
  height: 0.25,
  shape: "ellipse",
};

describe("occlusionFitScale", () => {
  it("no agranda imágenes pequeñas aunque over haya espacio de sobra", () => {
    expect(occlusionFitScale(40, 30, 1000, 800)).toBe(1);
  });

  it("reduce por el lado que se ajuste y conserva la proporción", () => {
    expect(occlusionFitScale(1000, 500, 400, 800)).toBe(0.4);
    expect(occlusionFitScale(500, 1000, 800, 400)).toBe(0.4);
  });
});

describe("occlusionRegionsMatch", () => {
  it("distingue regiones con la misma geometría pero distinta pista o puntos", () => {
    const base: ImageOcclusionRegion = {
      source: "assets/x.png",
      x: 0.1,
      y: 0.2,
      width: 0.3,
      height: 0.4,
      shape: "polygon",
      points: [{ x: 0.1, y: 0.2 }],
      hint: "A",
    };

    expect(occlusionRegionsMatch(base, { ...base })).toBe(true);
    expect(occlusionRegionsMatch(base, { ...base, hint: "B" })).toBe(false);
    expect(occlusionRegionsMatch(base, { ...base, points: [{ x: 0.9, y: 0.9 }] })).toBe(false);
  });
});

describe("appendOcclusionMasks", () => {
  it("usa el rect de la imagen como viewBox y estira el SVG a la capa", () => {
    const layer = document.createElement("div");
    Object.defineProperty(layer, "clientWidth", { value: 300, configurable: true });
    Object.defineProperty(layer, "clientHeight", { value: 200, configurable: true });
    const image = document.createElement("img");
    Object.defineProperty(image, "clientWidth", { value: 120, configurable: true });
    Object.defineProperty(image, "clientHeight", { value: 80, configurable: true });

    appendOcclusionMasks(layer, [first], image, "image-occlusion-mask", undefined, true);

    const svg = layer.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("0 0 120 80");
    expect(svg.getAttribute("width")).toBe("100%");
    const mask = layer.querySelector(".image-occlusion-mask")!;
    expect(mask.getAttribute("x")).toBe(String(0.1 * 120));
    expect(mask.getAttribute("y")).toBe(String(0.2 * 80));
  });

  it("cae a la capa si la imagen todavía no tiene dimensiones", () => {
    const layer = document.createElement("div");
    Object.defineProperty(layer, "clientWidth", { value: 640, configurable: true });
    Object.defineProperty(layer, "clientHeight", { value: 480, configurable: true });
    const image = document.createElement("img");

    appendOcclusionMasks(layer, [first], image);

    expect(layer.querySelector("svg")!.getAttribute("viewBox")).toBe("0 0 640 480");
  });
});

describe("updateImageOcclusionInContent", () => {
  it("mueve solo la región activa y conserva FSRS, texto y demás oclusiones", () => {
    const content = [
      "![[assets/anatomia.png]]",
      `image-occlusions:: ${JSON.stringify([first, second])}`,
      "card-s:: 2.7",
      "card-d:: 4.2",
      "last-reviewed:: 2026-10-20T10:00:00.000Z",
    ].join("\n");

    const updated = updateImageOcclusionInContent(content, first, {
      ...first,
      x: 0.25,
      y: 0.35,
      width: 0.25,
      height: 0.3,
    });

    const regions = parseImageOcclusions(updated);
    expect(regions).toHaveLength(2);
    expect(regions[0]).toMatchObject({ x: 0.25, y: 0.35, width: 0.25, height: 0.3 });
    expect(regions[1]).toEqual(second);
    expect(updated).toContain("card-s:: 2.7");
    expect(updated).toContain("card-d:: 4.2");
    expect(updated).toContain("last-reviewed:: 2026-10-20T10:00:00.000Z");
    expect(updated.split("\n")[0]).toBe("![[assets/anatomia.png]]");
  });

  it("usa el índice preferido cuando hay regiones con la misma geometría", () => {
    const duplicate = { ...first, hint: "segunda" };
    const content = `imagen\nimage-occlusions:: ${JSON.stringify([first, duplicate])}`;
    const updated = updateImageOcclusionInContent(
      content,
      duplicate,
      { ...duplicate, x: 0.4 },
      1
    );
    const regions = parseImageOcclusions(updated);
    expect(regions[0]).toMatchObject({ x: 0.1 });
    expect(regions[1]).toMatchObject({ x: 0.4, hint: "segunda" });
  });

  it("no modifica nada si la región no pertenece al bloque", () => {
    const content = `imagen\nimage-occlusions:: ${JSON.stringify([first])}`;
    const missing = { ...second, source: "otra.png" };
    expect(updateImageOcclusionInContent(content, missing, { ...missing, x: 0.8 })).toBe(content);
  });

  it("conserva una propiedad inválida sin romper el guardado", () => {
    const content = "imagen\nimage-occlusions:: [{rota: true}]";
    expect(updateImageOcclusionInContent(content, first, first)).toBe(content);
  });

  it("impide que la región activa salga de la imagen", () => {
    const clamped = clampImageOcclusionRegion({
      ...first,
      x: 0.95,
      y: -0.4,
      width: 0.5,
      height: 0.05,
    });
    expect(clamped.x).toBeCloseTo(0.5);
    expect(clamped.y).toBe(0);
    expect(clamped.width).toBeCloseTo(0.5);
    expect(clamped.height).toBeCloseTo(0.05);
  });
});
