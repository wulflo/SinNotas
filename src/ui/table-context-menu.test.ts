// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { getTableContextMenu } from "./table-context-menu";

describe("getTableContextMenu", () => {
  it("crea el menú una vez y despacha las acciones", () => {
    const onAction = vi.fn();
    const menu = getTableContextMenu({ onAction });
    expect(menu.className).toContain("table-context-menu");
    expect(menu.parentElement).toBe(document.body);
    expect(getTableContextMenu({ onAction })).toBe(menu);

    const item = menu.querySelector<HTMLElement>('[data-action="delete-row"]');
    item?.click();
    expect(onAction).toHaveBeenCalledWith("delete-row");

    const format = menu.querySelector<HTMLElement>('[data-action="fmt:bold"]');
    format?.click();
    expect(onAction).toHaveBeenCalledWith("fmt:bold");
  });
});
