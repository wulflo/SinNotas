import { ACCENT_COLORS, DEFAULT_ACCENT, isAccentColor } from "../store/appearance-preference";
// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { ImageOcclusionRegion, PageData } from "../types";
import {
  isAndroidRuntime,
  requireElement,
  RATING_BUTTONS,
  cloneOcclusionRegion,
  clonePages,
  errorMessage,
  formatTaskDateKey,
  hexToHsl,
  sameStringArray,
} from "./review-helpers";

describe("hexToHsl", () => {
  it("convierte primarios y extremos", () => {
    expect(hexToHsl("#ff0000")).toEqual([0, 100, 50]);
    expect(hexToHsl("#00ff00")).toEqual([120, 100, 50]);
    expect(hexToHsl("#0000ff")).toEqual([240, 100, 50]);
    expect(hexToHsl("#000000")).toEqual([0, 0, 0]);
    expect(hexToHsl("#ffffff")).toEqual([0, 0, 100]);
  });
});

describe("sameStringArray", () => {
  it("compara contenido y nulos", () => {
    expect(sameStringArray(null, null)).toBe(true);
    expect(sameStringArray(null, [])).toBe(false);
    expect(sameStringArray(["a", "b"], ["a", "b"])).toBe(true);
    expect(sameStringArray(["a", "b"], ["b", "a"])).toBe(false);
    expect(sameStringArray(["a"], ["a", "b"])).toBe(false);
  });
});

describe("errorMessage", () => {
  it("extrae el mensaje de Error y convierte el resto", () => {
    expect(errorMessage(new Error("boom"))).toBe("boom");
    expect(errorMessage("texto")).toBe("texto");
    expect(errorMessage(42)).toBe("42");
  });
});

describe("clonado", () => {
  it("clonePages no comparte referencias", () => {
    const pages: PageData[] = [
      { id: "p", title: "P", path: "p.md", blocks: [{ id: "b", type: "text", content: "x", children: [] }] },
    ];
    const copy = clonePages(pages);
    copy[0].title = "Cambiada";
    copy[0].blocks[0].content = "y";
    expect(pages[0].title).toBe("P");
    expect(pages[0].blocks[0].content).toBe("x");
  });

  it("cloneOcclusionRegion copia los puntos", () => {
    const region: ImageOcclusionRegion = {
      source: "a.png",
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      points: [{ x: 1, y: 2 }],
    };
    const copy = cloneOcclusionRegion(region);
    copy.points![0].x = 9;
    expect(region.points![0].x).toBe(1);
  });
});

describe("formatTaskDateKey", () => {
  it("formatea la fecha incluyendo el año", () => {
    expect(formatTaskDateKey("2026-12-03")).toContain("2026");
    expect(formatTaskDateKey("2026-12-03")).not.toContain("Invalid");
  });
});

describe("acentos y calificaciones", () => {
  it("reconoce solo acentos declarados y el por defecto existe", () => {
    expect(isAccentColor("teal")).toBe(true);
    expect(isAccentColor("nope")).toBe(false);
    expect(isAccentColor(null)).toBe(false);
    expect(ACCENT_COLORS.some((accent) => accent.id === DEFAULT_ACCENT)).toBe(true);
    expect(new Set(ACCENT_COLORS.map((accent) => accent.id)).size).toBe(ACCENT_COLORS.length);
  });

  it("los cuatro botones van en orden 1-4 con clases únicas", () => {
    expect(RATING_BUTTONS.map((button) => button.rating)).toEqual([1, 2, 3, 4]);
    expect(new Set(RATING_BUTTONS.map((button) => button.className)).size).toBe(4);
  });
});

describe("helpers de plantilla", () => {
  it("requireElement devuelve el nodo o falla con mensaje claro", () => {
    const root = document.createElement("div");
    root.innerHTML = '<span class="x"></span>';
    expect(requireElement(root, ".x").tagName).toBe("SPAN");
    expect(() => requireElement(root, ".no-existe")).toThrow("Falta el elemento .no-existe");
  });

  it("fuera de Tauri no se considera runtime Android", () => {
    expect(isAndroidRuntime()).toBe(false);
  });
});
