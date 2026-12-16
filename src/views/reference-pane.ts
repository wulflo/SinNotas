/**
 * Panel derecho de referencias: apertura/cierre, grafo de notas conectadas y
 * restauración tras recargar. Extraído de `desktop.ts` como controlador.
 */
import type { PageData } from "../types";
import { GraphView } from "./graph-view";
import { referenceGraphPages } from "./graph-neighborhood";

export interface ReferencePaneHost {
  translate(text: string): string;
  splitViewEnabled(): boolean;
  getPages(): PageData[];
  getCurrentPageTitle(): string | null;
  loadPage(title: string): Promise<void> | void;
  buildGraphEdges(): Promise<Map<string, string[]> | null>;
  /** Pinta las ranuras (y opcionalmente añade una nota). */
  renderSlots(title?: string): void;
  /** Títulos de referencia actuales. */
  getTitles(): string[];
  /** Añade una ranura si cabe; devuelve true si lo hizo. */
  addSlot(): boolean;
  refreshScrollNav(): void;
}

export interface ReferencePaneOptions {
  pane: HTMLElement;
  graphSection: HTMLElement;
  splitButton: HTMLButtonElement | null;
  graphToggle: HTMLButtonElement | null;
  closeButton: HTMLButtonElement | null;
  addButton: HTMLButtonElement | null;
  resizer: HTMLElement | null;
  storageKey: string;
  stackBreakpoint: number;
  maxSlots: number;
  host: ReferencePaneHost;
}

export class ReferencePaneController {
  private graphView: GraphView | null = null;
  private graphRun = 0;
  /** Última nota pintada en el grafo (evita renders redundantes). */
  private graphOrigin: string | null = null;

  constructor(private readonly options: ReferencePaneOptions) {
    const { graphToggle, closeButton, addButton, splitButton, pane } = options;
    graphToggle?.addEventListener("click", () => {
      const collapsed = options.graphSection.classList.toggle("is-collapsed");
      const label = options.host.translate(collapsed ? "Mostrar grafo" : "Ocultar grafo");
      graphToggle.title = label;
      graphToggle.setAttribute("aria-label", label);
      graphToggle.setAttribute("aria-expanded", String(!collapsed));
      if (!collapsed) void this.renderGraph();
      options.host.refreshScrollNav();
    });
    closeButton?.addEventListener("click", () => this.close());
    addButton?.addEventListener("click", () => {
      if (options.host.getTitles().length >= options.maxSlots) return;
      options.host.addSlot();
    });
    splitButton?.addEventListener("click", () => {
      // Una sola acción «Ver referencias»: abre con el grafo arriba.
      if (pane.hidden) this.showGraph();
      else this.close();
    });
    if (!options.host.splitViewEnabled() && splitButton) splitButton.hidden = true;
    splitButton?.setAttribute("aria-pressed", String(!pane.hidden));
  }

  isOpen(): boolean {
    return !this.options.pane.hidden;
  }

  open(title?: string): void {
    const { host, pane, resizer, storageKey, stackBreakpoint } = this.options;
    if (!host.splitViewEnabled()) return;
    // El PDF lateral ya ocupa el costado del editor.
    if (document.body.classList.contains("pdf-editor-split-active")) return;
    document.body.classList.add("editor-split-active");
    pane.hidden = false;
    if (resizer) resizer.hidden = false;
    this.options.splitButton?.classList.add("active");
    this.options.splitButton?.setAttribute("aria-pressed", "true");
    localStorage.setItem(storageKey, "true");
    host.renderSlots(title);
    // En modo apilado (ventana estrecha) el panel va debajo del editor: si el
    // usuario estaba desplazado en la nota, hay que traerlo a la vista.
    if (window.matchMedia(`(max-width: ${stackBreakpoint}px)`).matches) {
      requestAnimationFrame(() => pane.scrollIntoView({ block: "nearest" }));
    }
    host.refreshScrollNav();
  }

  close(): void {
    const { host, pane, resizer, storageKey } = this.options;
    document.body.classList.remove("editor-split-active");
    pane.hidden = true;
    if (resizer) resizer.hidden = true;
    this.options.splitButton?.classList.remove("active");
    this.options.splitButton?.setAttribute("aria-pressed", "false");
    localStorage.setItem(storageKey, "false");
    this.hideGraph();
    host.refreshScrollNav();
  }

  /** Dibuja la vecindad de 1 salto de la nota abierta. */
  async renderGraph(): Promise<void> {
    const { graphSection, host } = this.options;
    if (graphSection.hidden) return;
    if (graphSection.classList.contains("is-collapsed")) return;
    if (!this.graphView) {
      this.graphView = new GraphView("reference-graph-canvas", (title) => {
        void host.loadPage(title);
      });
    }
    const run = ++this.graphRun;
    const edges = await host.buildGraphEdges();
    if (run !== this.graphRun || !this.graphView) return;
    const origin = host.getCurrentPageTitle();
    this.graphView.updateData(
      referenceGraphPages(host.getPages(), origin, edges ?? undefined),
      edges ?? undefined
    );
    this.graphView.resetView();
    if (origin) {
      this.graphView.selectNode(origin);
      this.graphView.centerOn(origin);
    }
    this.graphView.resize();
    this.graphOrigin = origin;
  }

  /**
   * Al cambiar de nota el grafo debe seguir a la nota abierta. Se llama desde
   * el render del editor; con el panel cerrado no hace nada.
   */
  refreshGraphForCurrentPage(): void {
    const { graphSection, host } = this.options;
    if (graphSection.hidden) return;
    if (graphSection.classList.contains("is-collapsed")) return;
    if (host.getCurrentPageTitle() === this.graphOrigin) return;
    void this.renderGraph();
  }

  /** Abre las referencias con el grafo en la parte superior. */
  showGraph(): void {
    const { graphSection, host } = this.options;
    if (!host.splitViewEnabled()) return;
    // Mismo guard que `open()`: el PDF lateral ya ocupa el costado.
    if (document.body.classList.contains("pdf-editor-split-active")) return;
    this.open();
    graphSection.hidden = false;
    void this.renderGraph();
    host.refreshScrollNav();
  }

  hideGraph(): void {
    this.options.graphSection.hidden = true;
    this.graphRun += 1;
  }

  /** Restaura el panel tras recargar; solo si el flag sigue activo. */
  restore(): void {
    const { splitButton, storageKey, host } = this.options;
    if (!splitButton) return;
    // En el editor completo de Android el botón está oculto por CSS; tampoco
    // debe reaparecer el panel guardado de otra sesión.
    if (document.body.classList.contains("mobile-full-editor")) return;
    if (!host.splitViewEnabled()) {
      splitButton.hidden = true;
      return;
    }
    if (localStorage.getItem(storageKey) !== "true") return;
    requestAnimationFrame(() => this.showGraph());
  }
}
