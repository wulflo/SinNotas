/** Estado visual de la navegación lateral de Mobile. */

/** Marca en la sidebar la sección activa. */
export function syncSidebarActive(root: ParentNode, name: string): void {
  root
    .querySelectorAll<HTMLElement>(".mobile-sidebar-section[data-section]")
    .forEach((button) => {
      button.classList.toggle("mobile-sidebar-action--accent", button.dataset.section === name);
    });
}
