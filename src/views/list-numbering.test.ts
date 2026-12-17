// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { BlockNode } from "../types";
import {
  LIST_MARKER_STORAGE_KEY,
  listLetter,
  listNumberingLabels,
  readListMarkerStyle,
  writeListMarkerStyle,
} from "./list-numbering";

function block(id: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content: id, children, collapsed: false };
}

describe("numeración jerárquica de listas", () => {
  it("numera por ruta con el ciclo número, número, letra, letra", () => {
    const tree = [
      block("A", [block("A1"), block("A2", [block("X")])]),
      block("B"),
    ];
    const labels = listNumberingLabels(tree);
    expect(labels.get("A")).toBe("1");
    expect(labels.get("A1")).toBe("1.1");
    expect(labels.get("A2")).toBe("1.2");
    expect(labels.get("X")).toBe("1.2a");
    expect(labels.get("B")).toBe("2");
  });

  it("repite el ciclo a partir del quinto nivel", () => {
    const tree = [block("d1", [block("d2", [block("d3", [block("d4", [block("d5"), block("d6")])])])])];
    const labels = listNumberingLabels(tree);
    // Solo los dos primeros niveles llevan puntos; el resto se concatena.
    expect(labels.get("d5")).toBe("1.1aa1");
    expect(labels.get("d6")).toBe("1.1aa2");
  });

  it("convierte índices en letras de hoja de cálculo", () => {
    expect(listLetter(1)).toBe("a");
    expect(listLetter(26)).toBe("z");
    expect(listLetter(27)).toBe("aa");
    expect(listLetter(28)).toBe("ab");
  });

  it("persiste el modo elegido", () => {
    localStorage.clear();
    expect(readListMarkerStyle()).toBe("bullets");
    writeListMarkerStyle("ordered");
    expect(readListMarkerStyle()).toBe("ordered");
    expect(localStorage.getItem(LIST_MARKER_STORAGE_KEY)).toBe("ordered");
    writeListMarkerStyle("bullets");
    expect(readListMarkerStyle()).toBe("bullets");
  });

  beforeEach(() => {
    localStorage.clear();
  });
});
