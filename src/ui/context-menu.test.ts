// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { positionContextMenu } from "./context-menu";

function menu(width: number, height: number): HTMLElement {
  const element = document.createElement("div");
  Object.defineProperty(element, "offsetWidth", { value: width });
  Object.defineProperty(element, "offsetHeight", { value: height });
  return element;
}

const viewport = { width: 1000, height: 800 };

describe("positionContextMenu", () => {
  it("coloca el menú en el puntero si cabe", () => {
    const element = menu(200, 100);
    positionContextMenu(element, 300, 200, viewport);
    expect(element.style.left).toBe("300px");
    expect(element.style.top).toBe("200px");
  });

  it("lo pega a los bordes con 10 px de margen", () => {
    const element = menu(200, 100);
    positionContextMenu(element, 9999, 9999, viewport);
    expect(element.style.left).toBe("790px");
    expect(element.style.top).toBe("690px");
  });

  it("nunca sale por arriba ni por la izquierda", () => {
    const element = menu(200, 100);
    positionContextMenu(element, -50, -50, viewport);
    expect(element.style.left).toBe("10px");
    expect(element.style.top).toBe("10px");
  });
});
