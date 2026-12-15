/**
 * Submenús de los menús contextuales: abrir/cerrar, posicionar junto al menú
 * padre y cablear hover, clic y teclado.
 */
export function closeContextSubmenu(submenu: HTMLElement): void {
  submenu.classList.remove("is-open");
  submenu.querySelector<HTMLElement>(".context-submenu-trigger")?.setAttribute("aria-expanded", "false");
  const panel = submenu.querySelector<HTMLElement>(".context-submenu-panel");
  if (panel) panel.style.top = "";
}

export function closeAllContextSubmenus(menu?: HTMLElement): void {
  const root = menu ?? document;
  root.querySelectorAll<HTMLElement>(".context-submenu.is-open").forEach(closeContextSubmenu);
}

function positionContextSubmenu(submenu: HTMLElement): void {
  const menu = submenu.closest<HTMLElement>(".custom-context-menu");
  const panel = submenu.querySelector<HTMLElement>(".context-submenu-panel");
  if (!menu || !panel) return;

  panel.style.top = "-6px";
  const menuRect = menu.getBoundingClientRect();
  const submenuRect = submenu.getBoundingClientRect();
  const panelWidth = panel.offsetWidth;
  const spaceRight = window.innerWidth - menuRect.right;
  const spaceLeft = menuRect.left;
  menu.classList.toggle("submenus-left", spaceRight < panelWidth + 12 && spaceLeft > spaceRight);

  const panelHeight = panel.offsetHeight;
  const minTop = 8 - submenuRect.top;
  const maxTop = window.innerHeight - 8 - panelHeight - submenuRect.top;
  let top = -6;
  if (top > maxTop) top = maxTop;
  if (top < minTop) top = minTop;
  panel.style.top = `${top}px`;
}

export function openContextSubmenu(submenu: HTMLElement): void {
  const menu = submenu.closest<HTMLElement>(".custom-context-menu");
  menu?.querySelectorAll<HTMLElement>(".context-submenu.is-open").forEach((other) => {
    if (other !== submenu) closeContextSubmenu(other);
  });
  submenu.classList.add("is-open");
  submenu.querySelector<HTMLElement>(".context-submenu-trigger")?.setAttribute("aria-expanded", "true");
  positionContextSubmenu(submenu);
}

export function initializeContextSubmenus(menu: HTMLElement): void {
  menu.querySelectorAll<HTMLElement>(".context-submenu").forEach((submenu) => {
    const trigger = submenu.querySelector<HTMLButtonElement>(".context-submenu-trigger");
    if (!trigger) return;
    let closeTimer: number | null = null;

    const cancelClose = () => {
      if (closeTimer !== null) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }
    };
    const scheduleClose = () => {
      cancelClose();
      closeTimer = window.setTimeout(() => {
        closeTimer = null;
        closeContextSubmenu(submenu);
      }, 160);
    };

    submenu.addEventListener("mouseenter", () => {
      cancelClose();
      openContextSubmenu(submenu);
    });
    submenu.addEventListener("mouseleave", (event) => {
      if (event.relatedTarget instanceof Node && submenu.contains(event.relatedTarget)) return;
      scheduleClose();
    });
    trigger.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      cancelClose();
      openContextSubmenu(submenu);
      trigger.focus({ preventScroll: true });
    });
    trigger.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openContextSubmenu(submenu);
        submenu.querySelector<HTMLElement>(".context-submenu-panel .menu-item")?.focus();
      } else if (event.key === "ArrowLeft" || event.key === "Escape") {
        event.preventDefault();
        closeContextSubmenu(submenu);
        trigger.focus();
      }
    });
    submenu.querySelector<HTMLElement>(".context-submenu-panel")?.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "Escape") return;
      event.preventDefault();
      closeContextSubmenu(submenu);
      trigger.focus();
    });
    submenu.addEventListener("focusin", () => {
      cancelClose();
      openContextSubmenu(submenu);
    });
    submenu.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && submenu.contains(event.relatedTarget)) return;
      scheduleClose();
    });
  });
}

