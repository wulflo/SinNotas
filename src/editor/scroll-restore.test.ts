// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { isUserScrollKey, scrollTopPreservingAnchor } from "./scroll-restore";

const key = (value: string, options?: KeyboardEventInit): boolean =>
  isUserScrollKey(new KeyboardEvent("keydown", { key: value, ...options }));

describe("isUserScrollKey", () => {
  it("ignora los atajos de edición que no desplazan", () => {
    expect(key("Tab")).toBe(false);
    expect(key("Tab", { shiftKey: true })).toBe(false);
    expect(key("Enter")).toBe(false);
    expect(key("a")).toBe(false);
    expect(key("Backspace")).toBe(false);
  });

  it("reconoce las teclas que sí desplazan", () => {
    expect(key("ArrowDown")).toBe(true);
    expect(key("PageDown")).toBe(true);
    expect(key("Home")).toBe(true);
    expect(key(" ")).toBe(true);
  });
});

describe("scrollTopPreservingAnchor", () => {
  it("compensa el cambio de posición del bullet ancla tras reconstruir el árbol", () => {
    expect(scrollTopPreservingAnchor(800, 200, 260)).toBe(860);
    expect(scrollTopPreservingAnchor(800, 200, 140)).toBe(740);
  });

  it("conserva el scroll anterior si el bullet no se pudo localizar", () => {
    expect(scrollTopPreservingAnchor(800, null, 260)).toBe(800);
  });
});
