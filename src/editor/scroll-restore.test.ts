// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { isUserScrollKey } from "./scroll-restore";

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
