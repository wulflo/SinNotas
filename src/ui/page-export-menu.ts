/**
 * Menú desplegable de exportación de la página: apertura/cierre animados, con
 * cierre al hacer clic fuera. Extraído de `desktop.ts`.
 */
import { MENU_CLOSE_MS, motionDuration, replayAnimation } from "./display-menu";

export interface PageExportMenuOptions {
  dropdown: HTMLElement;
  toggle: HTMLElement;
  /** Al abrir (p. ej. ocultar acciones no disponibles en esta plataforma). */
  onOpen?(): void;
}

export class PageExportMenu {
  private closeTimer: number | null = null;

  constructor(private readonly options: PageExportMenuOptions) {
    const { dropdown, toggle } = options;
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      this.setOpen(!this.isOpen());
    });
    dropdown.addEventListener("click", (event) => event.stopPropagation());
    window.addEventListener("click", (event) => {
      if (!(event.target instanceof Node) || !dropdown.contains(event.target)) {
        this.setOpen(false);
      }
    });
  }

  isOpen(): boolean {
    return !this.options.dropdown.hidden && this.closeTimer === null;
  }

  setOpen(open: boolean): void {
    const { dropdown, toggle, onOpen } = this.options;
    if (open) {
      if (this.closeTimer !== null) {
        window.clearTimeout(this.closeTimer);
        this.closeTimer = null;
      }
      dropdown.classList.remove("is-menu-closing");
      dropdown.hidden = false;
      onOpen?.();
      toggle.setAttribute("aria-expanded", "true");
      replayAnimation(dropdown, "is-menu-opening");
      return;
    }

    if (dropdown.hidden || this.closeTimer !== null) return;
    dropdown.classList.remove("is-menu-opening");
    dropdown.classList.add("is-menu-closing");
    toggle.setAttribute("aria-expanded", "false");

    const finish = (): void => {
      this.closeTimer = null;
      dropdown.classList.remove("is-menu-closing");
      dropdown.hidden = true;
    };
    const delay = motionDuration(MENU_CLOSE_MS);
    if (delay === 0) {
      finish();
      return;
    }
    this.closeTimer = window.setTimeout(finish, delay);
  }
}
