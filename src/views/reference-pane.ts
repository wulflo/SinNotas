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
  /** Asegura la pestaña del título (si viene) y repinta el panel. */
  renderSlots(title?: string): void;
  /** Marca el grafo como pestaña activa. */
  activateGraphTab(): void;
  refreshScrollNav(): void;
}

export interface ReferencePaneOptions {
  pane: HTMLElement;
  graphSection: HTMLElement;
  splitButton: HTMLButtonElement | null;
  closeButton: HTMLButtonElement | null;
  resizer: HTMLElement | null;
  storageKey: string;
  stackBreakpoint: number;
  host: ReferencePaneHost;
}

export class ReferencePaneController {
  private graphView: GraphView | null = null;
  private graphRun = 0;
  private graphResizeObserver: ResizeObserver | null = null;
  /** Última nota pintada en el grafo (evita renders redundantes). */
  private graphOrigin: string | null = null;

  constructor(private readonly options: ReferencePaneOptions) {
    const { closeButton, splitButton, pane } = options;
    closeButton?.addEventListener("click", () => this.close());
    splitButton?.addEventListener("click", () => {
      // Una sola acción «Ver referencias»: abre con el grafo activo.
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

  /** Activa o desactiva la pestaña del grafo (es el contenido del panel). */
  setGraphActive(active: boolean): void {
    const { graphSection, host } = this.options;
    graphSection.hidden = !active;
    if (active) {
      this.observeGraphSize();
      void this.renderGraph();
    } else {
      this.graphRun += 1; // descarta el render en curso
    }
    host.refreshScrollNav();
  }

  /** Reajusta el lienzo cuando cambia el tamaño real de la sección (ancho del
   * panel arrastrado, alto tras montar las pestañas…). `resize()` ya compara
   * tamaños, así que las llamadas redundantes son baratas. */
  private observeGraphSize(): void {
    if (this.graphResizeObserver || typeof ResizeObserver === "undefined") return;
    this.graphResizeObserver = new ResizeObserver(() => {
      if (this.options.graphSection.hidden) return;
      this.graphView?.resize();
    });
    this.graphResizeObserver.observe(this.options.graphSection);
  }

  /** Dibuja la vecindad de 1 salto de la nota abierta. */
  async renderGraph(): Promise<void> {
    const { graphSection, host } = this.options;
    if (graphSection.hidden) return;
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
    if (host.getCurrentPageTitle() === this.graphOrigin) return;
    void this.renderGraph();
  }

  /** Abre las referencias con el grafo activo. */
  showGraph(): void {
    const { host } = this.options;
    if (!host.splitViewEnabled()) return;
    // Mismo guard que `open()`: el PDF lateral ya ocupa el costado.
    if (document.body.classList.contains("pdf-editor-split-active")) return;
    this.open();
    this.options.host.activateGraphTab();
  }

  hideGraph(): void {
    this.setGraphActive(false);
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
