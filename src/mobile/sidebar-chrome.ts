import { translate } from "../i18n";

/** Estado visual de la navegación lateral de Mobile. */

/** Marca en la sidebar la sección activa. */
export function syncSidebarActive(root: ParentNode, name: string): void {
  root
    .querySelectorAll<HTMLElement>(".mobile-sidebar-section[data-section]")
    .forEach((button) => {
      button.classList.toggle("mobile-sidebar-action--accent", button.dataset.section === name);
    });
}

/** La sidebar es overlay (off-canvas) en pantallas estrechas. */
export function isSidebarOverlay(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(max-width: 479px)").matches
  );
}

/** Etiqueta accesible y tooltip de la marca de la sidebar. */
export function setSidebarLabel(brand: HTMLElement, label: string): void {
  brand.setAttribute("aria-label", translate(label));
  brand.setAttribute("title", translate(label));
}
