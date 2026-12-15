// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { syncSidebarActive } from "./sidebar-chrome";

describe("syncSidebarActive", () => {
  it("marca solo la sección activa", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <button class="mobile-sidebar-section" data-section="review"></button>
      <button class="mobile-sidebar-section" data-section="tasks"></button>
      <button class="mobile-sidebar-section" data-section="pages"></button>`;
    syncSidebarActive(root, "tasks");
    const buttons = [...root.querySelectorAll<HTMLElement>(".mobile-sidebar-section")];
    expect(buttons.map((button) => button.classList.contains("mobile-sidebar-action--accent"))).toEqual([
      false,
      true,
      false,
    ]);
  });
});
