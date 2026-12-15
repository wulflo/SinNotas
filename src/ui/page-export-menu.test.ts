// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageExportMenu } from "./page-export-menu";
import { MENU_CLOSE_MS } from "./display-menu";

function setup(onOpen = vi.fn()) {
  const dropdown = document.createElement("div");
  dropdown.hidden = true;
  const toggle = document.createElement("button");
  document.body.append(toggle, dropdown);
  const menu = new PageExportMenu({ dropdown, toggle, onOpen });
  return { menu, dropdown, toggle, onOpen };
}

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

describe("PageExportMenu", () => {
  it("abre y cierra con el toggle", () => {
    vi.useFakeTimers();
    const { menu, dropdown, toggle, onOpen } = setup();
    toggle.click();
    expect(dropdown.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(onOpen).toHaveBeenCalled();
    expect(menu.isOpen()).toBe(true);

    toggle.click();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    vi.advanceTimersByTime(MENU_CLOSE_MS);
    expect(dropdown.hidden).toBe(true);
    expect(menu.isOpen()).toBe(false);
  });

  it("se cierra al hacer clic fuera", () => {
    vi.useFakeTimers();
    const { dropdown } = setup();
    dropdown.hidden = false;
    dropdown.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(dropdown.hidden).toBe(false);
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    vi.advanceTimersByTime(MENU_CLOSE_MS);
    expect(dropdown.hidden).toBe(true);
  });
});
