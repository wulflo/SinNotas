/**
 * Splash local de una superficie (Ajustes, Flashcards).
 *
 * Solo aparece si la carga tarda más que `delayMs`: una apertura rápida no
 * muestra nada y no se percibe un parpadeo. Una vez visible se mantiene un
 * mínimo (`minVisibleMs`) para que no desaparezca a medio fundido. No bloquea
 * la interacción: es una capa informativa, no un modal.
 */
export type SurfaceSplashKind = "settings" | "flashcards";

const SVG_NS = "http://www.w3.org/2000/svg";

export interface SurfaceSplashOptions {
  delayMs?: number;
  minVisibleMs?: number;
}

function createSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.classList.add("surface-splash-mark");
  return svg;
}

/** Engranaje de Ajustes (mismo trazo que el icono de la barra). */
function createSettingsMark(): SVGSVGElement {
  const svg = createSvg();
  const circle = document.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", "12");
  circle.setAttribute("cy", "12");
  circle.setAttribute("r", "3");
  const gear = document.createElementNS(SVG_NS, "path");
  gear.setAttribute(
    "d",
    "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
  );
  svg.append(circle, gear);
  return svg;
}

/** Abanico de tres cartas para Flashcards. */
function createFlashcardsMark(): SVGSVGElement {
  const svg = createSvg();
  const cards = [
    { x: 3.4, y: 6.4, rotate: -14 },
    { x: 8.5, y: 5.2, rotate: 0 },
    { x: 13.6, y: 6.4, rotate: 14 },
  ];
  for (const card of cards) {
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", String(card.x));
    rect.setAttribute("y", String(card.y));
    rect.setAttribute("width", "7");
    rect.setAttribute("height", "13");
    rect.setAttribute("rx", "1.6");
    rect.setAttribute(
      "transform",
      `rotate(${card.rotate} ${card.x + 3.5} ${card.y + 6.5})`
    );
    svg.appendChild(rect);
  }
  return svg;
}

export class SurfaceSplash {
  private readonly element: HTMLDivElement;
  private readonly delayMs: number;
  private readonly minVisibleMs: number;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  private shownAt = 0;
  private visible = false;

  constructor(
    container: HTMLElement,
    kind: SurfaceSplashKind,
    label: string,
    options: SurfaceSplashOptions = {}
  ) {
    this.delayMs = options.delayMs ?? 150;
    this.minVisibleMs = options.minVisibleMs ?? 320;

    this.element = document.createElement("div");
    this.element.className = `surface-splash surface-splash--${kind}`;
    this.element.hidden = true;
    this.element.setAttribute("aria-hidden", "true");

    const inner = document.createElement("div");
    inner.className = "surface-splash-inner";
    inner.appendChild(kind === "settings" ? createSettingsMark() : createFlashcardsMark());

    const text = document.createElement("span");
    text.className = "surface-splash-label";
    text.textContent = label;

    const bar = document.createElement("span");
    bar.className = "surface-splash-bar";
    bar.appendChild(document.createElement("span"));

    inner.append(text, bar);
    this.element.appendChild(inner);
    container.appendChild(this.element);
  }

  /** Pide mostrar el splash; si la carga termina antes del retardo, no aparece. */
  show(): void {
    if (this.showTimer !== null || this.visible) return;
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.showTimer = setTimeout(() => {
      this.showTimer = null;
      this.visible = true;
      this.shownAt = performance.now();
      this.element.hidden = false;
      // Un frame con `hidden` ya quitado para que la transición de opacidad
      // arranque desde 0 en vez de saltar directamente al estado visible.
      void this.element.offsetWidth;
      this.element.classList.add("is-visible");
    }, this.delayMs);
  }

  hide(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
    if (!this.visible) return;
    const remaining = Math.max(0, this.minVisibleMs - (performance.now() - this.shownAt));
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.hideTimer = null;
      this.visible = false;
      this.element.classList.remove("is-visible");
      this.element.hidden = true;
    }, remaining);
  }
}
