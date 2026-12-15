// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { isSidebarOverlay, setSidebarLabel, syncSidebarActive } from "./sidebar-chrome";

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

describe("estado de la sidebar", () => {
  it("detecta el modo overlay por ancho", () => {
    window.matchMedia = ((query: string) => ({ matches: query.includes("479") })) as unknown as typeof window.matchMedia;
    expect(isSidebarOverlay()).toBe(true);
    window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
    expect(isSidebarOverlay()).toBe(false);
  });

  it("escribe etiqueta accesible y tooltip", () => {
    const brand = document.createElement("div");
    setSidebarLabel(brand, "Repaso");
    expect(brand.getAttribute("aria-label")).toBe("Repaso");
    expect(brand.getAttribute("title")).toBe("Repaso");
  });
});
