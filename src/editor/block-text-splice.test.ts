// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { BlockNode } from "../types";
import { spliceTextIntoBlockContent } from "./block-text-splice";

function block(id: string, content: string): BlockNode {
  return { id, type: "text", content, children: [] };
}

describe("spliceTextIntoBlockContent", () => {
  it("inserta el texto en la posición del caret (start == end)", () => {
    const b = block("b1", "hola");
    spliceTextIntoBlockContent(b, 2, 2, "X");
    expect(b.content).toBe("hoXla");
  });

  it("reemplaza el rango seleccionado", () => {
    const b = block("b1", "hola");
    spliceTextIntoBlockContent(b, 1, 3, "X");
    expect(b.content).toBe("hXa");
  });

  it("ignora offsets fuera del contenido visible", () => {
    const b = block("b1", "hola");
    spliceTextIntoBlockContent(b, 0, 99, "X");
    spliceTextIntoBlockContent(b, 5, 2, "X");
    spliceTextIntoBlockContent(b, -1, 0, "X");
    expect(b.content).toBe("hola");
  });

  it("conserva el prefijo de tarea y las propiedades", () => {
    const b = block("b1", "TODO item\nprop:: v");
    spliceTextIntoBlockContent(b, 1, 4, "X");
    expect(b.content).toBe("TODO iX\nprop:: v");
  });
});
