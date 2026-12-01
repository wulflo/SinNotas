/**
 * Editor de oclusiones de imagen para Mobile: réplica responsive del editor de
 * Desktop (`src/desktop.ts openImageOcclusionEditor`). Mismas capacidades
 * (contrato `src/editor/occlusion-editor-contract.ts`): herramientas
 * Seleccionar/Dibujar, forma rect/elipse/polígono, color, pista, modo
 * hide-one/hide-all, agrupar/desagrupar con `cId`, escala 90/110 %, rotación
 * ±15°, alinear, distribuir, marquee (incluso fuera de la imagen), selección
 * múltiple con ancla (Ctrl/Shift, Ctrl+A, G), movimiento conjunto, resize con
 * 8 tiradores, historial Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y/Supr (límite 60), marco
 * envolvente de grupos, lista lateral con borrado y `occlusionFitScale`.
 *
 * Reusa los helpers compartidos de `src/editor/image-occlusion.ts`. No pinta
 * apariencia propia más allá de clases: la estética se pule en `mobile.css`.
 */
import { translate } from "../i18n";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";
import {
  appendOcclusionMasks,
  clampImageOcclusionRegion,
  groupOcclusionRegions,
  nextOcclusionGroupId,
  occlusionFitScale,
  occlusionGroupFrames,
  occlusionHandleIndices,
  ungroupOcclusionRegions,
} from "../editor/image-occlusion";
import type { ImageOcclusionRegion, OcclusionMode } from "../types";

export type OcclusionShape = NonNullable<ImageOcclusionRegion["shape"]>;
export type OcclusionTool = "draw" | "select";
type OcclusionAlignment = "left" | "center" | "right" | "top" | "middle" | "bottom";

const HISTORY_LIMIT = 60;
const SCALE_FACTOR_DOWN = 0.9;
const SCALE_FACTOR_UP = 1.1;
const ROTATION_STEP = 15;
// Pinch-zoom sobre la zona izquierda (contenedor de imagen): no afecta la sidebar.
export const OCCLUSION_ZOOM_MIN = 1;
export const OCCLUSION_ZOOM_MAX = 4;
export const OCCLUSION_ZOOM_STEP = 0.25;
function clampZoom(value: number): number { return Math.max(OCCLUSION_ZOOM_MIN, Math.min(OCCLUSION_ZOOM_MAX, value)); }
function distance(a: { x: number; y: number }, b: { x: number; y: number }): number { return Math.hypot(a.x - b.x, a.y - b.y); }

interface PointerAction {
  pointerId: number;
  mode: "move" | "resize" | "marquee" | "draw";
  start: { x: number; y: number };
  originalRegion?: ImageOcclusionRegion;
  originalRegions?: ImageOcclusionRegion[];
  moveIndices?: number[];
  regionIndex?: number;
  edge?: string;
}

interface Rect { x: number; y: number; width: number; height: number }

function cloneRegion(region: ImageOcclusionRegion): ImageOcclusionRegion {
  return {
    ...region,
    ...(region.points ? { points: region.points.map((vertex) => ({ ...vertex })) } : {}),
  };
}

function regionWithPolygonBounds(
  source: string,
  points: Array<{ x: number; y: number }>,
  color: string,
  hint: string
): ImageOcclusionRegion {
  const xs = points.map(({ x }) => x);
  const ys = points.map(({ y }) => y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return {
    source,
    x,
    y,
    width: Math.max(0.01, Math.max(...xs) - x),
    height: Math.max(0.01, Math.max(...ys) - y),
    shape: "polygon",
    points: points.map((point) => ({ ...point })),
    color,
    hint,
  };
}

function resizeOcclusionRegion(region: ImageOcclusionRegion, factor: number): ImageOcclusionRegion {
  const centerX = region.x + region.width / 2;
  const centerY = region.y + region.height / 2;
  const width = Math.min(1, region.width * factor);
  const height = Math.min(1, region.height * factor);
  const x = Math.max(0, Math.min(1 - width, centerX - width / 2));
  const y = Math.max(0, Math.min(1 - height, centerY - height / 2));
  const points = region.points?.map((point) => ({
    x: x + ((point.x - region.x) / region.width) * width,
    y: y + ((point.y - region.y) / region.height) * height,
  }));
  return { ...region, x, y, width, height, points };
}

function moveOcclusionRegion(region: ImageOcclusionRegion, nextX: number, nextY: number): ImageOcclusionRegion {
  const x = Math.max(0, Math.min(1 - region.width, nextX));
  const y = Math.max(0, Math.min(1 - region.height, nextY));
  const dx = x - region.x;
  const dy = y - region.y;
  return {
    ...region,
    x,
    y,
    points: region.points?.map((point) => ({
      x: Math.max(0, Math.min(1, point.x + dx)),
      y: Math.max(0, Math.min(1, point.y + dy)),
    })),
  };
}

function regionIntersectsMarquee(region: ImageOcclusionRegion, marquee: Rect): boolean {
  return !(
    region.x + region.width < marquee.x ||
    region.x > marquee.x + marquee.width ||
    region.y + region.height < marquee.y ||
    region.y > marquee.y + marquee.height
  );
}

const SVG = {
  select: '<path d="m5 3 14 8-6 2-2 6z"/>',
  draw: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M12 8v8M8 12h8"/>',
  group: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M10 6.5h4a3.5 3.5 0 0 1 3.5 3.5v4"/>',
  ungroup: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><path d="M6.5 10v4a3.5 3.5 0 0 0 3.5 3.5h4"/>',
  scaleDown: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  scaleUp: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/>',
  rotateLeft: '<path d="M4 9a9 9 0 1 1-1 5"/><path d="M4 4v5h5"/>',
  rotateRight: '<path d="M20 9a9 9 0 1 0 1 5"/><path d="M20 4v5h-5"/>',
  alignLeft: '<path d="M4 3v18"/><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="8" height="4" rx="1"/>',
  alignCenter: '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  alignRight: '<path d="M20 3v18"/><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="9" y="14" width="8" height="4" rx="1"/>',
  alignTop: '<path d="M3 4h18"/><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="8" rx="1"/>',
  alignMiddle: '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="8" height="4" rx="1"/>',
  alignBottom: '<path d="M3 20h18"/><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="9" width="4" height="8" rx="1"/>',
  distributeH: '<rect x="3" y="8" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="8" rx="1"/><rect x="17" y="8" width="4" height="8" rx="1"/><path d="M7 12h3M14 12h3"/>',
  distributeV: '<rect x="8" y="3" width="8" height="4" rx="1"/><rect x="8" y="10" width="8" height="4" rx="1"/><rect x="8" y="17" width="8" height="4" rx="1"/><path d="M12 7v3M12 14v3"/>',
  finishPolygon: '<path d="m5 13 4 4L19 7"/>',
  cancel: '<path d="M6 6l12 12M18 6 6 18"/>',
  save: '<path d="m5 13 4 4L19 7"/>',
};

function svgIcon(path: string): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}

export interface OcclusionEditorInit {
  regions: ImageOcclusionRegion[];
  mode: OcclusionMode;
  source: string;
  resolveImageUrl: (source: string) => Promise<string | null>;
  onSave: () => void;
  onCancel: () => void;
  onError?: (message: string) => void;
}

export class MobileOcclusionEditor {
  readonly root: HTMLElement;
  private regions: ImageOcclusionRegion[] = [];
  private mode: OcclusionMode = "hide-one";
  private source = "";
  private readonly resolveImageUrl: (source: string) => Promise<string | null>;
  private readonly onSaveCb: () => void;
  private readonly onCancelCb: () => void;
  private readonly onError: (message: string) => void;

  private tool: OcclusionTool = "draw";
  private shape: OcclusionShape = "rect";
  private color = "#4ade80";
  private selectedIndices = new Set<number>();
  private selectionAnchor: number | null = null;
  private pointerAction: PointerAction | null = null;
  private draft: ImageOcclusionRegion | null = null;
  private polygonPoints: Array<{ x: number; y: number }> = [];
  private marquee: Rect | null = null;
  private marqueePx: Rect | null = null;
  private marqueeStartPx: { x: number; y: number } | null = null;
  private zoom = 1;
  private baseFitWidth = 0;
  private baseFitHeight = 0;
  private readonly activePointers = new Map<number, { x: number; y: number }>();
  private pinch: { startDist: number; startZoom: number } | null = null;
  private undoStack: ImageOcclusionRegion[][] = [];
  private redoStack: ImageOcclusionRegion[][] = [];

  private readonly viewport: HTMLElement;
  private readonly stage: HTMLElement;
  private readonly image: HTMLImageElement;
  private readonly layer: HTMLElement;
  private readonly marqueeEl: HTMLElement;
  private readonly list: HTMLElement;
  private readonly hintInput: HTMLInputElement;
  private readonly colorInput: HTMLInputElement;
  private readonly modeSelect: HTMLSelectElement;
  private readonly shapeSelect: HTMLSelectElement;
  private readonly toolSelectBtn: HTMLButtonElement;
  private readonly toolDrawBtn: HTMLButtonElement;
  private readonly groupBtn: HTMLButtonElement;
  private readonly ungroupBtn: HTMLButtonElement;
  private readonly finishPolygonBtn: HTMLButtonElement;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(root: HTMLElement, init: OcclusionEditorInit) {
    this.root = root;
    this.resolveImageUrl = init.resolveImageUrl;
    this.onSaveCb = init.onSave;
    this.onCancelCb = init.onCancel;
    this.onError = init.onError ?? (() => undefined);
    this.source = init.source;
    this.mode = init.mode;
    this.regions = init.regions.map(cloneRegion);

    root.classList.add("occlusion-editor-root");
    root.innerHTML = this.template(); // markup propio de confianza; valores dinámicos escapados con escapeHtml

    this.viewport = this.q("[data-occlusion-viewport]");
    this.stage = this.q(".image-occlusion-stage");
    this.image = this.q(".image-occlusion-source") as HTMLImageElement;
    this.layer = this.q(".image-occlusion-layer");
    this.marqueeEl = this.q(".image-occlusion-marquee");
    this.list = this.q(".image-occlusion-list");
    this.hintInput = this.q(".image-occlusion-hint") as HTMLInputElement;
    this.colorInput = this.q(".image-occlusion-color") as HTMLInputElement;
    this.modeSelect = this.q(".image-occlusion-mode") as HTMLSelectElement;
    this.shapeSelect = this.q(".image-occlusion-shape") as HTMLSelectElement;
    this.toolSelectBtn = this.q('[data-occlusion-tool="select"]') as HTMLButtonElement;
    this.toolDrawBtn = this.q('[data-occlusion-tool="draw"]') as HTMLButtonElement;
    this.groupBtn = this.q(".image-occlusion-group") as HTMLButtonElement;
    this.ungroupBtn = this.q(".image-occlusion-ungroup") as HTMLButtonElement;
    this.finishPolygonBtn = this.q(".image-occlusion-finish-polygon") as HTMLButtonElement;

    this.modeSelect.value = this.mode;
    this.colorInput.value = this.color;
    this.onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);

    this.bind();
    this.loadImage();
    this.render();
  }

  private q<T extends Element = HTMLElement>(selector: string): T {
    const el = this.root.querySelector(selector);
    if (!el) throw new Error(`Oclusión: falta ${selector}`);
    return el as T;
  }

  private template(): string {
    const t = (s: string): string => escapeHtml(translate(s));
    return `
      <div class="image-occlusion-viewport mobile-occlusion-viewport" data-occlusion-viewport>
        <div class="image-occlusion-stage mobile-occlusion-stage" data-occlusion-stage>
          <img class="image-occlusion-source" data-occlusion-image alt="${t("Imagen para oclusión")}" decoding="async" />
          <div class="image-occlusion-layer" data-occlusion-masks></div>
          <div class="image-occlusion-marquee" hidden></div>
        </div>
      </div>
      <aside class="image-occlusion-sidebar mobile-occlusion-sidebar">
        <div class="image-occlusion-toolbar" aria-label="${t("Herramientas de oclusión")}">
          <div class="image-occlusion-tool-group">
            <span class="image-occlusion-tool-label">${t("Herramienta")}</span>
            <div class="image-occlusion-align-tools">
              <button class="oc-icon-btn oc-icon-btn-wide" type="button" data-occlusion-tool="select" title="${t("Seleccionar")}" aria-label="${t("Seleccionar")}">${svgIcon(SVG.select)}<span>${t("Seleccionar")}</span></button>
              <button class="oc-icon-btn oc-icon-btn-wide active" type="button" data-occlusion-tool="draw" title="${t("Dibujar")}" aria-label="${t("Dibujar")}">${svgIcon(SVG.draw)}<span>${t("Dibujar")}</span></button>
            </div>
          </div>
          <label>
            <span>${t("Forma")}</span>
            <select class="image-occlusion-shape" data-occlusion-shape>
              <option value="rect">${t("Rectángulo")}</option>
              <option value="ellipse">${t("Elipse")}</option>
              <option value="polygon">${t("Polígono")}</option>
            </select>
          </label>
          <label>
            <span>${t("Color")}</span>
            <input class="image-occlusion-color" type="color" value="#4ade80" />
          </label>
          <label>
            <span>${t("Modo")}</span>
            <select class="image-occlusion-mode" data-occlusion-mode>
              <option value="hide-one">${t("Ocultar uno, pedir uno")}</option>
              <option value="hide-all">${t("Ocultar todos, pedir uno")}</option>
            </select>
          </label>
          <div class="image-occlusion-group-tools">
            <button class="oc-icon-btn oc-icon-btn-wide image-occlusion-group" data-occlusion-group type="button" title="${t("Agrupar")}" aria-label="${t("Agrupar")}" disabled>${svgIcon(SVG.group)}<span>${t("Agrupar")}</span></button>
            <button class="oc-icon-btn oc-icon-btn-wide image-occlusion-ungroup" data-occlusion-ungroup type="button" title="${t("Desagrupar")}" aria-label="${t("Desagrupar")}" disabled>${svgIcon(SVG.ungroup)}<span>${t("Desagrupar")}</span></button>
          </div>
          <label class="image-occlusion-hint-control">
            <span>${t("Pista / texto")}</span>
            <input class="image-occlusion-hint" type="text" placeholder="${t("Escribe una pista para el área seleccionada")}" />
          </label>
          <div class="image-occlusion-scale-tools">
            <button class="oc-icon-btn" data-occlusion-scale-down type="button" title="${t("Reducir al 90%")}" aria-label="${t("Reducir al 90%")}">${svgIcon(SVG.scaleDown)}</button>
            <button class="oc-icon-btn" data-occlusion-scale-up type="button" title="${t("Ampliar al 110%")}" aria-label="${t("Ampliar al 110%")}">${svgIcon(SVG.scaleUp)}</button>
            <button class="oc-icon-btn" data-occlusion-rotate-left type="button" title="${t("Girar 15° a la izquierda")}" aria-label="${t("Girar 15° a la izquierda")}">${svgIcon(SVG.rotateLeft)}</button>
            <button class="oc-icon-btn" data-occlusion-rotate-right type="button" title="${t("Girar 15° a la derecha")}" aria-label="${t("Girar 15° a la derecha")}">${svgIcon(SVG.rotateRight)}</button>
          </div>
          <div class="image-occlusion-tool-group">
            <span class="image-occlusion-tool-label">${t("Alinear")}</span>
            <div class="image-occlusion-align-tools">
              <button class="oc-icon-btn" data-occlusion-align="left" type="button" title="${t("Alinear el área seleccionada a la izquierda")}" aria-label="${t("Alinear el área seleccionada a la izquierda")}">${svgIcon(SVG.alignLeft)}</button>
              <button class="oc-icon-btn" data-occlusion-align="center" type="button" title="${t("Centrar horizontalmente el área seleccionada")}" aria-label="${t("Centrar horizontalmente el área seleccionada")}">${svgIcon(SVG.alignCenter)}</button>
              <button class="oc-icon-btn" data-occlusion-align="right" type="button" title="${t("Alinear el área seleccionada a la derecha")}" aria-label="${t("Alinear el área seleccionada a la derecha")}">${svgIcon(SVG.alignRight)}</button>
              <button class="oc-icon-btn" data-occlusion-align="top" type="button" title="${t("Alinear el área seleccionada arriba")}" aria-label="${t("Alinear el área seleccionada arriba")}">${svgIcon(SVG.alignTop)}</button>
              <button class="oc-icon-btn" data-occlusion-align="middle" type="button" title="${t("Centrar verticalmente el área seleccionada")}" aria-label="${t("Centrar verticalmente el área seleccionada")}">${svgIcon(SVG.alignMiddle)}</button>
              <button class="oc-icon-btn" data-occlusion-align="bottom" type="button" title="${t("Alinear el área seleccionada abajo")}" aria-label="${t("Alinear el área seleccionada abajo")}">${svgIcon(SVG.alignBottom)}</button>
            </div>
          </div>
          <div class="image-occlusion-tool-group">
            <span class="image-occlusion-tool-label">${t("Distribuir")}</span>
            <div class="image-occlusion-align-tools">
              <button class="oc-icon-btn" data-occlusion-distribute="horizontal" type="button" title="${t("Distribuir todas las áreas horizontalmente")}" aria-label="${t("Distribuir todas las áreas horizontalmente")}">${svgIcon(SVG.distributeH)}</button>
              <button class="oc-icon-btn" data-occlusion-distribute="vertical" type="button" title="${t("Distribuir todas las áreas verticalmente")}" aria-label="${t("Distribuir todas las áreas verticalmente")}">${svgIcon(SVG.distributeV)}</button>
            </div>
          </div>
          <button class="oc-icon-btn oc-icon-btn-wide image-occlusion-finish-polygon" type="button" hidden>${svgIcon(SVG.finishPolygon)}<span>${t("Finalizar polígono")}</span></button>
          <span class="image-occlusion-instructions">${t("Dibuja el polígono haciendo clic en cada punto y finalízalo con doble clic.")}</span>
        </div>
        <div class="image-occlusion-list"></div>
      </aside>
    `;
  }

  private bind(): void {
    this.viewport.addEventListener("pointerdown", (e) => this.onPointerDown(e as PointerEvent));
    this.viewport.addEventListener("pointermove", (e) => this.onPointerMove(e as PointerEvent));
    this.viewport.addEventListener("pointerup", (e) => this.onPointerUp(e as PointerEvent));
    this.viewport.addEventListener("pointercancel", (e) => this.onPointerCancel(e as PointerEvent));

    this.toolSelectBtn.addEventListener("click", () => { this.tool = "select"; this.render(); });
    this.toolDrawBtn.addEventListener("click", () => { this.tool = "draw"; this.render(); });
    this.shapeSelect.addEventListener("change", () => {
      const shape = this.shapeSelect.value;
      if (shape !== "rect" && shape !== "ellipse" && shape !== "polygon") return;
      this.shape = shape;
      this.polygonPoints = [];
      this.draft = null;
      this.render();
    });
    this.colorInput.addEventListener("input", () => {
      this.color = this.colorInput.value;
      this.editedIndices().forEach((index) => { const r = this.regions[index]; if (r) r.color = this.color; });
      this.render();
    });
    this.modeSelect.addEventListener("change", () => {
      this.mode = this.modeSelect.value === "hide-all" ? "hide-all" : "hide-one";
    });
    this.groupBtn.addEventListener("click", () => this.groupSelected());
    this.ungroupBtn.addEventListener("click", () => this.ungroupSelected());
    this.q("[data-occlusion-scale-down]").addEventListener("click", () => this.scaleSelected(SCALE_FACTOR_DOWN));
    this.q("[data-occlusion-scale-up]").addEventListener("click", () => this.scaleSelected(SCALE_FACTOR_UP));
    this.q("[data-occlusion-rotate-left]").addEventListener("click", () => this.rotateSelected(-ROTATION_STEP));
    this.q("[data-occlusion-rotate-right]").addEventListener("click", () => this.rotateSelected(ROTATION_STEP));
    this.root.querySelectorAll<HTMLButtonElement>("[data-occlusion-align]").forEach((button) => {
      button.addEventListener("click", () => this.alignSelected(button.dataset.occlusionAlign as OcclusionAlignment));
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-occlusion-distribute]").forEach((button) => {
      button.addEventListener("click", () => this.distribute(button.dataset.occlusionDistribute === "vertical" ? "vertical" : "horizontal"));
    });
    this.finishPolygonBtn.addEventListener("click", () => this.finishPolygon());
    this.hintInput.addEventListener("focus", () => this.captureHistory());
    this.hintInput.addEventListener("input", () => {
      this.editedIndices().forEach((index) => { const r = this.regions[index]; if (r) r.hint = this.hintInput.value; });
      this.render();
    });

    document.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("resize", this.onResize);
    migrateSelect(this.modeSelect);
    migrateSelect(this.shapeSelect);
  }

  destroy(): void {
    document.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("resize", this.onResize);
    this.cancelPointer();
  }

  private readonly onResize = (): void => {
    this.fitImageToViewport();
    this.render();
  };

  getRegions(): ImageOcclusionRegion[] { return this.regions.map(cloneRegion); }
  getMode(): OcclusionMode { return this.mode; }
  getSource(): string { return this.source; }

  // ---- API de integración (botones externos Cancelar/Guardar) ----
  save(): void { this.onSaveCb(); }
  cancel(): void { this.onCancelCb(); }

  // ---- render ----
  render(): void {
    const image = this.image;
    const displayRegions = this.regions;
    this.toolSelectBtn.classList.toggle("active", this.tool === "select");
    this.toolDrawBtn.classList.toggle("active", this.tool === "draw");
    if (this.modeSelect.value !== this.mode) { this.modeSelect.value = this.mode; }
    syncCustomSelect(this.modeSelect);

    const selectedIndices = this.selectedIndices;
    const orderedSel = this.selectedOrdered();
    const selectedRegion = orderedSel.length > 0 ? this.regions[orderedSel[orderedSel.length - 1]] : null;
    const anySelected = selectedIndices.size > 0;
    this.groupBtn.disabled = selectedIndices.size < 2;
    this.ungroupBtn.disabled = !Array.from(selectedIndices).some((index) => typeof this.regions[index]?.cId === "number");
    if (this.hintInput.value !== (selectedRegion?.hint || "")) this.hintInput.value = selectedRegion?.hint || "";
    this.hintInput.disabled = !selectedRegion;
    if (selectedRegion?.color) this.colorInput.value = selectedRegion.color;
    // deshabilitar herramientas de escala/rotación/alineado sin selección
    const noSel = !anySelected;
    ["[data-occlusion-scale-down]", "[data-occlusion-scale-up]", "[data-occlusion-rotate-left]", "[data-occlusion-rotate-right]"].forEach((sel) => {
      const b = this.q(sel) as HTMLButtonElement; b.disabled = noSel;
    });
    this.root.querySelectorAll<HTMLButtonElement>("[data-occlusion-align]").forEach((b) => { b.disabled = noSel; });
    const distDisabled = this.regions.length < 3;
    this.root.querySelectorAll<HTMLButtonElement>("[data-occlusion-distribute]").forEach((b) => { b.disabled = distDisabled; });
    this.finishPolygonBtn.hidden = !(this.shape === "polygon" && this.polygonPoints.length >= 3);

    // lista lateral
    this.list.replaceChildren();
    if (this.regions.length === 0) {
      const empty = document.createElement("span");
      empty.className = "image-occlusion-empty";
      empty.textContent = translate("Todavía no hay áreas ocultas. Arrastra sobre la imagen para añadir una.");
      this.list.appendChild(empty);
    } else {
      this.regions.forEach((region, index) => {
        const row = document.createElement("div");
        row.className = `image-occlusion-list-item${selectedIndices.has(index) ? " selected" : ""}`;
        row.dataset.regionIndex = String(index);
        const label = document.createElement("span");
        label.textContent = `${translate("Área")} ${index + 1}${typeof region.cId === "number" ? ` · c${region.cId}` : ""}`;
        row.addEventListener("click", (event) => {
          if (event.target instanceof Element && event.target.closest("button")) return;
          this.selectRegion(index, event);
          this.render();
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn-icon";
        remove.title = `${translate("Eliminar área")} ${index + 1}`;
        remove.textContent = "×";
        remove.addEventListener("click", (event) => { event.stopPropagation(); this.deleteRegionAt(index); });
        row.append(label, remove);
        this.list.appendChild(row);
      });
    }

    // capas de máscara + selección + tiradores + grupos
    this.layer.replaceChildren();
    if (image.complete && image.naturalWidth > 0 && this.layer.clientWidth > 0) {
      appendOcclusionMasks(this.layer, displayRegions, image, "image-occlusion-mask", undefined, true);
      const handleIndices = new Set(occlusionHandleIndices(selectedIndices, orderedSel.length > 0 ? orderedSel[orderedSel.length - 1] : null));
      // marco envolvente de grupos
      occlusionGroupFrames(this.regions).forEach((frame) => {
        const box = document.createElement("div");
        box.className = "image-occlusion-group-frame";
        box.dataset.occlusionGroup = String(frame.cId);
        box.style.left = `${frame.x * 100}%`;
        box.style.top = `${frame.y * 100}%`;
        box.style.width = `${frame.width * 100}%`;
        box.style.height = `${frame.height * 100}%`;
        box.setAttribute("aria-hidden", "true");
        this.layer.appendChild(box);
      });
      this.regions.forEach((region, index) => {
        const selection = document.createElement("div");
        selection.className = `image-occlusion-selection${selectedIndices.has(index) ? " selected" : ""}`;
        selection.dataset.occlusionIndex = String(index);
        selection.style.left = `${region.x * 100}%`;
        selection.style.top = `${region.y * 100}%`;
        selection.style.width = `${region.width * 100}%`;
        selection.style.height = `${region.height * 100}%`;
        selection.style.transform = `rotate(${region.rotation || 0}deg)`;
        selection.setAttribute("aria-label", `${translate("Área")} ${index + 1}`);
        if (handleIndices.has(index)) {
          ["n", "ne", "e", "se", "s", "sw", "w", "nw"].forEach((edge) => {
            const handle = document.createElement("span");
            handle.className = `image-occlusion-resize-handle handle-${edge}`;
            handle.dataset.occlusionIndex = String(index);
            handle.dataset.occlusionHandle = edge;
            handle.setAttribute("aria-hidden", "true");
            selection.appendChild(handle);
          });
        }
        this.layer.appendChild(selection);
      });
      if (this.draft) appendOcclusionMasks(this.layer, [this.draft], image, "image-occlusion-mask", [this.draft], true);
    }

    // marquee
    if (this.marqueePx) {
      this.marqueeEl.hidden = false;
      this.marqueeEl.style.left = `${this.marqueePx.x}px`;
      this.marqueeEl.style.top = `${this.marqueePx.y}px`;
      this.marqueeEl.style.width = `${this.marqueePx.width}px`;
      this.marqueeEl.style.height = `${this.marqueePx.height}px`;
    } else this.marqueeEl.hidden = true;

  }

  // ---- selección ----
  private selectedOrdered(): number[] { return Array.from(this.selectedIndices).sort((a, b) => a - b); }
  private editedIndices(): number[] {
    if (this.selectedIndices.size > 0) return this.selectedOrdered();
    return [];
  }

  private selectRegion(index: number, modifiers?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }): void {
    const shift = Boolean(modifiers?.shiftKey);
    const ctrl = Boolean(modifiers?.ctrlKey || modifiers?.metaKey);
    if (shift && this.selectionAnchor !== null) {
      const start = Math.min(this.selectionAnchor, index);
      const end = Math.max(this.selectionAnchor, index);
      const next = new Set<number>(ctrl ? this.selectedIndices : []);
      for (let current = start; current <= end; current += 1) next.add(current);
      this.selectedIndices = next;
    } else if (ctrl) {
      if (this.selectedIndices.has(index)) this.selectedIndices.delete(index);
      else this.selectedIndices.add(index);
      this.selectionAnchor = index;
    } else {
      this.selectedIndices = new Set([index]);
      this.selectionAnchor = index;
    }
    const anchorRegion = this.regions[index];
    if (typeof anchorRegion?.cId === "number") {
      this.regions.forEach((region, current) => { if (region.cId === anchorRegion.cId) this.selectedIndices.add(current); });
    }
  }

  // ---- historial ----
  private captureHistory(): void {
    this.undoStack.push(this.regions.map(cloneRegion));
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }
  private applyHistory(regions: ImageOcclusionRegion[]): void {
    this.regions = regions.map(cloneRegion);
    this.selectedIndices = new Set(Array.from(this.selectedIndices).filter((index) => index < this.regions.length));
    this.selectionAnchor = null;
    this.render();
  }
  private undo(): void {
    const previous = this.undoStack.pop();
    if (!previous) { this.onError(translate("No hay cambios que deshacer.")); return; }
    this.redoStack.push(this.regions.map(cloneRegion));
    this.applyHistory(previous);
  }
  private redo(): void {
    const next = this.redoStack.pop();
    if (!next) { this.onError(translate("No hay cambios que rehacer.")); return; }
    this.undoStack.push(this.regions.map(cloneRegion));
    this.applyHistory(next);
  }

  // ---- operaciones ----
  private deleteRegionAt(index: number): void {
    this.captureHistory();
    this.regions = this.regions.filter((_r, i) => i !== index);
    this.selectedIndices = new Set(Array.from(this.selectedIndices).filter((i) => i !== index).map((i) => i > index ? i - 1 : i));
    this.selectionAnchor = null;
    this.render();
  }
  private deleteSelected(): void {
    const indices = this.editedIndices();
    if (indices.length === 0) return;
    this.captureHistory();
    const removed = new Set(indices);
    this.regions = this.regions.filter((_r, index) => !removed.has(index));
    this.selectedIndices = new Set();
    this.selectionAnchor = null;
    this.render();
  }
  private groupSelected(): void {
    if (this.selectedIndices.size < 2) return;
    this.captureHistory();
    const indices = this.selectedOrdered();
    this.regions = groupOcclusionRegions(this.regions, indices);
    this.render();
  }
  private ungroupSelected(): void {
    this.captureHistory();
    this.regions = ungroupOcclusionRegions(this.regions, Array.from(this.selectedIndices));
    this.render();
  }
  private finishPolygon(): void {
    if (this.polygonPoints.length < 3) return;
    this.captureHistory();
    this.regions.push({ ...regionWithPolygonBounds(this.source, this.polygonPoints, this.color, ""), cId: nextOcclusionGroupId(this.regions) });
    this.selectRegion(this.regions.length - 1);
    this.polygonPoints = [];
    this.draft = null;
    this.render();
  }
  private scaleSelected(factor: number): void {
    const indices = this.editedIndices();
    if (indices.length === 0) return;
    this.captureHistory();
    indices.forEach((index) => { const r = this.regions[index]; if (r) this.regions[index] = resizeOcclusionRegion(r, factor); });
    this.render();
  }
  private rotateSelected(angle: number): void {
    const indices = this.editedIndices();
    if (indices.length === 0) return;
    this.captureHistory();
    indices.forEach((index) => { const r = this.regions[index]; if (r) r.rotation = ((r.rotation || 0) + angle + 360) % 360; });
    this.render();
  }
  private alignSelected(alignment: OcclusionAlignment): void {
    const ordered = this.selectedOrdered();
    if (ordered.length === 0) return;
    const index = ordered[ordered.length - 1];
    const region = this.regions[index];
    if (!region) return;
    this.captureHistory();
    let x = region.x; let y = region.y;
    if (alignment === "left") x = 0;
    else if (alignment === "center") x = (1 - region.width) / 2;
    else if (alignment === "right") x = 1 - region.width;
    else if (alignment === "top") y = 0;
    else if (alignment === "middle") y = (1 - region.height) / 2;
    else if (alignment === "bottom") y = 1 - region.height;
    this.regions[index] = moveOcclusionRegion(region, x, y);
    this.render();
  }
  private distribute(axis: "horizontal" | "vertical"): void {
    if (this.regions.length < 3) { this.onError(translate("Añade al menos tres áreas para poder distribuirlas.")); return; }
    this.captureHistory();
    const isHorizontal = axis === "horizontal";
    const entries = this.regions.map((region, index) => ({ region, index }))
      .sort((left, right) => isHorizontal ? left.region.x - right.region.x : left.region.y - right.region.y);
    const first = entries[0]; const last = entries[entries.length - 1];
    const start = isHorizontal ? first.region.x : first.region.y;
    const end = isHorizontal ? last.region.x + last.region.width : last.region.y + last.region.height;
    const totalSize = entries.reduce((sum, entry) => sum + (isHorizontal ? entry.region.width : entry.region.height), 0);
    const gap = (end - start - totalSize) / (entries.length - 1);
    const firstCenter = isHorizontal ? first.region.x + first.region.width / 2 : first.region.y + first.region.height / 2;
    const lastCenter = isHorizontal ? last.region.x + last.region.width / 2 : last.region.y + last.region.height / 2;
    const centerStep = (lastCenter - firstCenter) / (entries.length - 1);
    let cursor = start + (isHorizontal ? first.region.width : first.region.height) + gap;
    entries.forEach((entry, position) => {
      if (position === 0 || position === entries.length - 1) return;
      const size = isHorizontal ? entry.region.width : entry.region.height;
      const coordinate = gap >= 0 ? cursor : firstCenter + centerStep * position - size / 2;
      this.regions[entry.index] = isHorizontal ? moveOcclusionRegion(entry.region, coordinate, entry.region.y) : moveOcclusionRegion(entry.region, entry.region.x, coordinate);
      cursor += size + Math.max(0, gap);
    });
    this.render();
  }

  // ---- punteros ----
  private imagePoint(event: PointerEvent): { x: number; y: number } | null {
    const bounds = this.image.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return null;
    return { x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)), y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)) };
  }
  private viewportPoint(event: PointerEvent): { x: number; y: number } | null {
    const viewport = this.q('[data-occlusion-viewport]');
    const bounds = viewport.getBoundingClientRect();
    if (bounds.width === 0 || bounds.height === 0) return null;
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  private onPointerDown(event: PointerEvent): void {
    // ignorar clics sobre controles
    if (event.target instanceof Element && event.target.closest(".image-occlusion-sidebar")) return;
    event.preventDefault();
    const viewport = this.viewport;
    this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    // Pellizco de dos dedos sobre la zona izquierda → pinch-zoom, cancela edición.
    if (this.activePointers.size >= 2) {
      this.cancelPointer();
      const pts = Array.from(this.activePointers.values());
      this.pinch = { startDist: Math.max(1, distance(pts[0], pts[1])), startZoom: this.zoom };
      this.pointerAction = null;
      this.draft = null;
      return;
    }

    if (event.button !== 0 || this.layer.clientWidth === 0 || this.layer.clientHeight === 0) return;
    const point = this.imagePoint(event);
    if (!point) return;

    const handle = event.target instanceof Element ? event.target.closest<HTMLElement>(".image-occlusion-resize-handle") : null;
    const selection = event.target instanceof Element ? event.target.closest<HTMLElement>(".image-occlusion-selection") : null;
    const target = handle || selection;
    const regionIndex = target ? Number(target.dataset.occlusionIndex) : Number.NaN;

    if (Number.isInteger(regionIndex) && this.regions[regionIndex]) {
      if (event.shiftKey || event.ctrlKey || event.metaKey) { this.selectRegion(regionIndex, event); this.render(); return; }
      if (this.tool === "select" && !this.selectedIndices.has(regionIndex)) {
        this.pointerAction = { pointerId: event.pointerId, mode: "marquee", start: point };
        this.marquee = { x: point.x, y: point.y, width: 0, height: 0 };
        try { viewport.setPointerCapture(event.pointerId); } catch { /* noop */ }
        this.render();
        return;
      }
      this.selectRegion(regionIndex);
      const originalRegion = cloneRegion(this.regions[regionIndex]);
      const clickedCId = this.regions[regionIndex].cId;
      const moveIndices = typeof clickedCId === "number"
        ? this.regions.flatMap((region, index) => (region.cId === clickedCId ? [index] : []))
        : this.selectedIndices.has(regionIndex) ? Array.from(this.selectedIndices) : [regionIndex];
      this.captureHistory();
      this.pointerAction = {
        pointerId: event.pointerId,
        mode: handle ? "resize" : "move",
        start: point,
        originalRegion,
        originalRegions: moveIndices.map((index) => cloneRegion(this.regions[index])),
        moveIndices,
        regionIndex,
        edge: handle?.dataset.occlusionHandle,
      };
      try { viewport.setPointerCapture(event.pointerId); } catch { /* noop */ }
      this.render();
      return;
    }

    // click en vacío
    if (!event.shiftKey) this.selectedIndices = new Set();
    this.selectionAnchor = null;
    if (this.tool === "select") {
      this.pointerAction = { pointerId: event.pointerId, mode: "marquee", start: point };
      this.marquee = { x: point.x, y: point.y, width: 0, height: 0 };
      const vpPoint = this.viewportPoint(event);
      this.marqueeStartPx = vpPoint;
      this.marqueePx = vpPoint ? { x: vpPoint.x, y: vpPoint.y, width: 0, height: 0 } : null;
      try { viewport.setPointerCapture(event.pointerId); } catch { /* noop */ }
      this.render();
      return;
    }
    if (this.shape === "polygon") {
      this.polygonPoints.push(point);
      this.draft = regionWithPolygonBounds(this.source, this.polygonPoints, this.color, "");
      if (event.detail >= 2) this.finishPolygon();
      else this.render();
      return;
    }
    this.captureHistory();
    this.pointerAction = { pointerId: event.pointerId, mode: "draw", start: point };
    this.draft = { source: this.source, x: point.x, y: point.y, width: 0, height: 0, shape: this.shape, color: this.color, hint: "" };
    try { viewport.setPointerCapture(event.pointerId); } catch { /* noop */ }
    this.render();
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.activePointers.has(event.pointerId)) this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    // Pinch-zoom (dos dedos) sobre la zona izquierda.
    if (this.pinch && this.activePointers.size >= 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.max(1, distance(pts[0], pts[1]));
      this.applyZoom(this.pinch.startZoom * (dist / this.pinch.startDist));
      return;
    }
    const action = this.pointerAction;
    if (!action || action.pointerId !== event.pointerId) return;
    const point = this.imagePoint(event);
    if (!point) return;
    if (action.mode === "marquee") {
      this.marquee = { x: Math.min(action.start.x, point.x), y: Math.min(action.start.y, point.y), width: Math.abs(point.x - action.start.x), height: Math.abs(point.y - action.start.y) };
      const vpPoint = this.viewportPoint(event);
      if (vpPoint && this.marqueeStartPx) {
        this.marqueePx = { x: Math.min(this.marqueeStartPx.x, vpPoint.x), y: Math.min(this.marqueeStartPx.y, vpPoint.y), width: Math.abs(vpPoint.x - this.marqueeStartPx.x), height: Math.abs(vpPoint.y - this.marqueeStartPx.y) };
      }
    } else if (action.mode === "draw") {
      this.draft = { source: this.source, x: Math.min(action.start.x, point.x), y: Math.min(action.start.y, point.y), width: Math.abs(point.x - action.start.x), height: Math.abs(point.y - action.start.y), shape: this.shape, color: this.color, hint: "" };
    } else if (action.originalRegion && action.regionIndex !== undefined) {
      const original = action.originalRegion;
      if (action.mode === "move") {
        const originals = action.originalRegions ?? [original];
        const indices = action.moveIndices ?? [action.regionIndex];
        const minX = Math.min(...originals.map((r) => r.x));
        const minY = Math.min(...originals.map((r) => r.y));
        const maxX = Math.max(...originals.map((r) => r.x + r.width));
        const maxY = Math.max(...originals.map((r) => r.y + r.height));
        const dx = Math.max(-minX, Math.min(1 - maxX, point.x - action.start.x));
        const dy = Math.max(-minY, Math.min(1 - maxY, point.y - action.start.y));
        originals.forEach((source, position) => {
          const index = indices[position];
          if (index === undefined) return;
          this.regions[index] = clampImageOcclusionRegion({
            ...source, x: source.x + dx, y: source.y + dy,
            points: source.points?.map((v) => ({ x: Math.max(0, Math.min(1, v.x + dx)), y: Math.max(0, Math.min(1, v.y + dy)) })),
          });
        });
      } else {
        const edge = action.edge || "";
        const left = edge.includes("w") ? Math.max(0, Math.min(original.x + original.width - 0.01, original.x + point.x - action.start.x)) : original.x;
        const right = edge.includes("e") ? Math.min(1, Math.max(original.x + 0.01, original.x + original.width + point.x - action.start.x)) : original.x + original.width;
        const top = edge.includes("n") ? Math.max(0, Math.min(original.y + original.height - 0.01, original.y + point.y - action.start.y)) : original.y;
        const bottom = edge.includes("s") ? Math.min(1, Math.max(original.y + 0.01, original.y + original.height + point.y - action.start.y)) : original.y + original.height;
        const resized: ImageOcclusionRegion = clampImageOcclusionRegion({ ...original, x: left, y: top, width: right - left, height: bottom - top });
        resized.points = original.points?.map((v) => ({ x: left + ((v.x - original.x) / original.width) * resized.width, y: top + ((v.y - original.y) / original.height) * resized.height }));
        this.regions[action.regionIndex] = resized;
      }
    }
    this.render();
  }

  private onPointerUp(event: PointerEvent): void {
    this.activePointers.delete(event.pointerId);
    if (this.pinch && this.activePointers.size < 2) { this.pinch = null; return; }
    const action = this.pointerAction;
    if (!action || action.pointerId !== event.pointerId) return;
    if (action.mode === "marquee") this.finishMarquee(event);
    if (action.mode === "draw" && this.draft) {
      const point = this.imagePoint(event);
      if (point) {
        const region: ImageOcclusionRegion = { ...this.draft, x: Math.min(action.start.x, point.x), y: Math.min(action.start.y, point.y), width: Math.abs(point.x - action.start.x), height: Math.abs(point.y - action.start.y) };
        if (region.width >= 0.01 && region.height >= 0.01) {
          this.regions.push({ ...region, cId: nextOcclusionGroupId(this.regions) });
          this.selectRegion(this.regions.length - 1);
        }
      }
    }
    this.pointerAction = null;
    this.draft = null;
    this.render();
  }

  private onPointerCancel(event: PointerEvent): void {
    this.activePointers.delete(event.pointerId);
    if (this.pinch) { this.pinch = null; return; }
    if (this.pointerAction?.pointerId !== event.pointerId) return;
    this.cancelPointer();
    this.render();
  }
  private cancelPointer(): void {
    this.pointerAction = null;
    this.draft = null;
    this.marquee = null;
    this.marqueePx = null;
    this.marqueeStartPx = null;
  }

  private finishMarquee(event: PointerEvent): void {
    if (!this.marquee) return;
    const matches = this.regions.map((region, index) => ({ region, index })).filter(({ region }) => regionIntersectsMarquee(region, this.marquee!)).map(({ index }) => index);
    if (!event.shiftKey) { this.selectedIndices = new Set(); this.selectionAnchor = null; }
    matches.forEach((index) => this.selectedIndices.add(index));
    // expandir selección a grupos completos
    Array.from(this.selectedIndices).forEach((index) => {
      const region = this.regions[index];
      if (typeof region?.cId === "number") this.regions.forEach((r, current) => { if (r.cId === region.cId) this.selectedIndices.add(current); });
    });
    if (matches.length > 0) this.selectionAnchor = matches[0];
    this.marquee = null; this.marqueePx = null; this.marqueeStartPx = null;
  }

  // ---- teclado ----
  private handleKeyDown(event: KeyboardEvent): void {
    const target = event.target;
    if (target instanceof HTMLElement && target.matches("input, textarea, select")) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && key === "z" && !event.shiftKey) { event.preventDefault(); this.undo(); return; }
    if ((mod && key === "y") || (mod && key === "z" && event.shiftKey)) { event.preventDefault(); this.redo(); return; }
    if (event.key === "Delete" || event.key === "Backspace") { event.preventDefault(); this.deleteSelected(); return; }
    if (mod && key === "a") { event.preventDefault(); this.selectedIndices = new Set(this.regions.map((_r, index) => index)); this.render(); return; }
    if (key === "g" && !mod && !event.altKey) { event.preventDefault(); this.groupSelected(); }
  }

  // ---- imagen ----
  private loadImage(): void {
    const image = this.image;
    image.onload = null; image.onerror = null;
    image.removeAttribute("src");
    this.stage.classList.remove("has-error");
    this.stage.style.removeProperty("width");
    this.stage.style.removeProperty("height");
    image.onload = () => {
      this.fitImageToViewport(); this.render();
      // Re-fit tras aplicar el layout de grid/dvh en Android.
      requestAnimationFrame(() => { this.fitImageToViewport(); this.render(); });
    };
    image.onerror = () => { this.stage.classList.add("has-error"); this.onError(translate("No se pudo cargar la imagen para editar la oclusión.")); };
    void this.resolveImageUrl(this.source).then((url) => {
      if (!url) { this.stage.classList.add("has-error"); this.onError(translate("No se pudo cargar la imagen para editar la oclusión.")); return; }
      image.src = url;
    }).catch(() => { this.stage.classList.add("has-error"); this.onError(translate("No se pudo cargar la imagen para editar la oclusión.")); });
  }

  /** Tamaño base: imagen ajustada al viewport sin agrandarla (`occlusionFitScale`). */
  fitImageToViewport(): void {
    const viewport = this.viewport;
    if (!this.image.naturalWidth || !this.image.naturalHeight) return;
    const cs = getComputedStyle(viewport);
    const width = Math.max(0, viewport.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    const height = Math.max(0, viewport.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom));
    const scale = occlusionFitScale(this.image.naturalWidth, this.image.naturalHeight, width, height);
    this.baseFitWidth = Math.round(this.image.naturalWidth * scale);
    this.baseFitHeight = Math.round(this.image.naturalHeight * scale);
    this.applyLayout();
  }

  /** Zoom actual (pinch). Escala el contenedor interno; la sidebar no se toca. */
  getZoom(): number { return this.zoom; }

  applyZoom(zoom: number): void {
    const next = clampZoom(zoom);
    if (Math.abs(next - this.zoom) < 0.001) return;
    this.zoom = next;
    this.applyLayout();
  }

  private applyLayout(): void {
    const w = Math.round(this.baseFitWidth * this.zoom);
    const h = Math.round(this.baseFitHeight * this.zoom);
    if (w <= 0 || h <= 0) return;
    this.image.style.width = `${w}px`; this.image.style.height = `${h}px`;
    this.stage.style.width = `${w}px`; this.stage.style.height = `${h}px`;
    // no ampliar por CSS adicional; el tamaño real crece para que `overflow` y
    // `appendOcclusionMasks` (`clientWidth`) sigan coincidiendo con la máscara.
    this.stage.classList.toggle("is-zoomed", this.zoom > 1.001);
    this.render();
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
