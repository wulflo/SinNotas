import { describe, expect, it } from "vitest";
import { bestTextOn, contrastRatio, relativeLuminance } from "./contrast";

describe("contraste", () => {
  it("calcula la luminancia y la razón WCAG", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1, 5);
    expect(relativeLuminance("#000000")).toBeCloseTo(0, 5);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 1);
    expect(relativeLuminance("no-es-color")).toBeNull();
  });

  it("elige texto oscuro sobre acentos claros", () => {
    expect(bestTextOn(["#67e8f9", "#06b6d4"])).toBe("#061018");
    expect(bestTextOn(["#fbbf24", "#f59e0b"])).toBe("#061018");
  });

  it("elige texto claro sobre acentos oscuros", () => {
    expect(bestTextOn(["#0f766e", "#115e59"])).toBe("#ffffff");
  });

  it("cae al primera candidato si no hay colores válidos", () => {
    expect(bestTextOn(["transparent"])).toBe("#061018");
  });
});
