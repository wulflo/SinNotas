/**
 * Montaje de hojas (editores) como sección en la sidebar de Mobile: mover el
 * editor al cuerpo de la sección, devolverlo a su scrim y aparcar las hojas
 * montadas antes de vaciar el cuerpo. Extraído de `review-app.ts`.
 */

export interface SidebarSheetsRefs {
  sectionChip: HTMLElement;
  sectionChipName: HTMLElement;
  reviewControls: HTMLElement;
  settingsSheet: HTMLElement;
  fsrsSheet: HTMLElement;
  decksSheet: HTMLElement;
}

export interface SidebarSheetsHost {
  root: HTMLElement;
  closeSidebar(): void;
  /** Cierra la sección abierta (sin volver a aparcar). */
  closeSection(): void;
  syncOverlayState(): void;
  syncSidebarActive(name: string): void;
  updateTaskChip(): void;
  setCurrentSection(name: string): void;
}

export class SidebarSheets {
  constructor(
    private readonly refs: SidebarSheetsRefs,
    private readonly host: SidebarSheetsHost
  ) {}

  /** Mueve el editor de `sheet` al cuerpo de la sección y marca la sección. */
  mount(sheet: HTMLElement, label: string, name: string): void {
    const { root } = this.host;
    const view = root.querySelector<HTMLElement>("[data-section-view]");
    const body = view?.querySelector<HTMLElement>("[data-section-view-body]");
    const editor = sheet.querySelector<HTMLElement>(".mobile-editor");
    if (!view || !body || !editor) return;
    this.host.setCurrentSection(name);
    this.host.syncSidebarActive(name);
    this.host.updateTaskChip();
    this.host.closeSidebar();
    body.replaceChildren(editor);
    const main = root.querySelector<HTMLElement>(".mobile-main");
    if (main) main.scrollTop = 0;
    const scroller = root.querySelector<HTMLElement>(".mobile-content");
    if (scroller) scroller.scrollTop = 0;
    view.hidden = false;
    root.classList.add("has-section");
    root.querySelector<HTMLElement>(".mobile-main")?.classList.add("has-section");
    this.refs.sectionChipName.textContent = label;
    this.refs.sectionChip.hidden = false;
    this.refs.reviewControls.hidden = true;
    sheet.hidden = true;
    this.host.syncOverlayState();
  }

  /** Devuelve el editor a su scrim y cierra la sección. */
  unmount(sheet: HTMLElement): void {
    const editor = sheet.querySelector<HTMLElement>(".mobile-editor");
    if (editor) sheet.appendChild(editor);
    this.host.closeSection();
    this.host.syncOverlayState();
  }

  /**
   * Devuelve al scrim las hojas montadas dentro de `[data-section-view-body]`.
   * Si se vacía el cuerpo sin devolverlas, el editor se pierde y esa sección ya
   * no se puede volver a abrir.
   */
  park(): void {
    const body = this.host.root.querySelector<HTMLElement>("[data-section-view-body]");
    if (!body) return;
    const sheets: Array<[HTMLElement, string]> = [
      [this.refs.fsrsSheet, ".mobile-fsrs-editor"],
      [this.refs.decksSheet, ".mobile-decks-editor"],
      [this.refs.settingsSheet, ".mobile-settings-editor"],
    ];
    for (const [sheet, selector] of sheets) {
      const editor = body.querySelector<HTMLElement>(selector);
      if (editor) sheet.appendChild(editor);
    }
  }
}
