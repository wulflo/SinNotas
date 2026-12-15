// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  closeAllContextSubmenus,
  closeContextSubmenu,
  initializeContextSubmenus,
  openContextSubmenu,
} from "./context-submenu";

function menu(): HTMLElement {
  const element = document.createElement("div");
  element.className = "custom-context-menu";
  element.innerHTML = `
    <div class="context-submenu">
      <button class="context-submenu-trigger" aria-expanded="false">Más</button>
      <div class="context-submenu-panel"><div class="menu-item">Opción</div></div>
    </div>`;
  document.body.appendChild(element);
  return element;
}

const submenuOf = (root: HTMLElement): HTMLElement =>
  root.querySelector<HTMLElement>(".context-submenu")!;

describe("submenús contextuales", () => {
  it("abre y cierra actualizando aria-expanded", () => {
    const root = menu();
    const submenu = submenuOf(root);
    openContextSubmenu(submenu);
    expect(submenu.classList.contains("is-open")).toBe(true);
    expect(submenu.querySelector("button")?.getAttribute("aria-expanded")).toBe("true");
    closeContextSubmenu(submenu);
    expect(submenu.classList.contains("is-open")).toBe(false);
    expect(submenu.querySelector("button")?.getAttribute("aria-expanded")).toBe("false");
  });

  it("cierra todos los abiertos", () => {
    const root = menu();
    openContextSubmenu(submenuOf(root));
    closeAllContextSubmenus(root);
    expect(submenuOf(root).classList.contains("is-open")).toBe(false);
  });

  it("el clic del trigger abre el submenú", () => {
    const root = menu();
    initializeContextSubmenus(root);
    root.querySelector<HTMLButtonElement>(".context-submenu-trigger")?.click();
    expect(submenuOf(root).classList.contains("is-open")).toBe(true);
  });
});
