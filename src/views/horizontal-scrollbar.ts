/**
 * Barra de desplazamiento horizontal virtual.
 *
 * La nativa no permite controlar la longitud del asa ni su margen/padding, así
 * que se oculta la horizontal del contenedor y se pinta esta: carril al 30 %
 * del ancho (configurable), centrado, asa proporcional al contenido y arrastre
 * propio. Solo aparece cuando hay desbordamiento horizontal.
 */

export interface HorizontalScrollbarOptions {
  /** Contenedor que hace scroll (overflow-x). */
  scroller: HTMLElement;
  /** Dónde se monta la barra; debe ser posicionable (se le añade `relative`). */
  host: HTMLElement;
  /** Ancho del contenedor de la barra respecto al scroller (50 por defecto). */
  containerPercent?: number;
  /** Ancho del carril respecto al scroller (25 por defecto). */
  trackPercent?: number;
  /** Longitud mínima del asa en px. */
  minThumb?: number;
  /** Nombre accesible de la barra (rol scrollbar). */
  label?: string;
  /**
   * `overlay` flota sobre el borde inferior del scroller; `below` se coloca
   * justo debajo (para contenedores con espacio libre y sin tapar filas).
   */
  placement?: "overlay" | "below";
}

export interface HorizontalThumbMetrics {
  visible: boolean;
  thumbLength: number;
  thumbOffset: number;
  maxScrollLeft: number;
}

/** Geometría pura del asa, separada del DOM para poder probarla. */
export function horizontalThumbMetrics(
  clientWidth: number,
  scrollWidth: number,
  scrollLeft: number,
  trackLength: number,
  minThumb = 24
): HorizontalThumbMetrics {
  const maxScrollLeft = Math.max(0, scrollWidth - clientWidth);
  const visible = maxScrollLeft > 1 && trackLength > 0 && clientWidth > 0;
  if (!visible) {
    return { visible: false, thumbLength: 0, thumbOffset: 0, maxScrollLeft };
  }
  const ratio = Math.min(1, clientWidth / Math.max(1, scrollWidth));
  const thumbLength = Math.max(Math.min(minThumb, trackLength), trackLength * ratio);
  const travel = Math.max(0, trackLength - thumbLength);
  const offset =
    maxScrollLeft > 0
      ? (Math.max(0, Math.min(scrollLeft, maxScrollLeft)) / maxScrollLeft) * travel
      : 0;
  return { visible, thumbLength, thumbOffset: offset, maxScrollLeft };
}

export interface HorizontalScrollbarHandle {
  /** Recalcula posición, visibilidad y asa (llamar tras cambiar el contenido). */
  update(): void;
  destroy(): void;
}

export function installHorizontalScrollbar(
  options: HorizontalScrollbarOptions
): HorizontalScrollbarHandle {
  const { scroller, host } = options;
  const minThumb = options.minThumb ?? 24;
  const containerPercent = options.containerPercent ?? 70;
  const trackPercent = options.trackPercent ?? 25;
  if (getComputedStyle(host).position === "static") host.style.position = "relative";

  if (!scroller.id) {
    scroller.id = `hscroll-${Math.random().toString(36).slice(2, 9)}`;
  }

  const bar = document.createElement("div");
  bar.className = "virtual-hscroll";
  bar.setAttribute("role", "scrollbar");
  bar.setAttribute("aria-orientation", "horizontal");
  bar.setAttribute("aria-controls", scroller.id);
  bar.setAttribute("aria-label", options.label ?? "Horizontal scroll");
  bar.tabIndex = 0;

  const track = document.createElement("div");
  track.className = "virtual-hscroll-track";
  track.style.width = `${(trackPercent / containerPercent) * 100}%`;
  const thumb = document.createElement("div");
  thumb.className = "virtual-hscroll-thumb";
  track.appendChild(thumb);
  bar.appendChild(track);
  host.appendChild(bar);

  let metrics: HorizontalThumbMetrics = {
    visible: false,
    thumbLength: 0,
    thumbOffset: 0,
    maxScrollLeft: 0,
  };

  const update = (): void => {
    const hostRect = host.getBoundingClientRect();
    const scrollerRect = scroller.getBoundingClientRect();
    if (hostRect.width <= 0 || scrollerRect.width <= 0) {
      bar.classList.remove("is-visible");
      return;
    }
    // 22 px de alto + 18 px de aire respecto al borde inferior del scroller.
    const placement = options.placement ?? "overlay";
    bar.style.top = `${
      placement === "below"
        ? Math.round(scrollerRect.bottom - hostRect.top + 6)
        : Math.round(scrollerRect.bottom - hostRect.top - 40)
    }px`;

    // Contenedor al 50 % centrado sobre el scroller; dentro, carril al 35 %.
    const barWidth = Math.round(scrollerRect.width * (containerPercent / 100));
    bar.style.width = `${barWidth}px`;
    bar.style.left = `${Math.round(
      scrollerRect.left - hostRect.left + (scrollerRect.width - barWidth) / 2
    )}px`;

    metrics = horizontalThumbMetrics(
      scroller.clientWidth,
      scroller.scrollWidth,
      scroller.scrollLeft,
      track.clientWidth,
      minThumb
    );
    bar.classList.toggle("is-visible", metrics.visible);
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(Math.max(0, scroller.scrollWidth - scroller.clientWidth)));
    bar.setAttribute("aria-valuenow", String(Math.round(scroller.scrollLeft)));
    thumb.style.width = `${metrics.thumbLength}px`;
    thumb.style.transform = `translateX(${metrics.thumbOffset}px)`;
  };

  const scrollToThumbCenter = (clientX: number): void => {
    const trackRect = track.getBoundingClientRect();
    const travel = Math.max(0, trackRect.width - metrics.thumbLength);
    if (travel <= 0 || metrics.maxScrollLeft <= 0) return;
    const desired = clientX - trackRect.left - metrics.thumbLength / 2;
    scroller.scrollLeft =
      (Math.max(0, Math.min(travel, desired)) / travel) * metrics.maxScrollLeft;
  };

  const onThumbPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    event.preventDefault();
    thumb.setPointerCapture(event.pointerId);
    bar.classList.add("is-dragging");
    const startX = event.clientX;
    const startScroll = scroller.scrollLeft;
    const travel = Math.max(1, track.clientWidth - metrics.thumbLength);
    const onMove = (move: PointerEvent): void => {
      scroller.scrollLeft =
        startScroll + ((move.clientX - startX) / travel) * metrics.maxScrollLeft;
    };
    const onEnd = (): void => {
      bar.classList.remove("is-dragging");
      thumb.removeEventListener("pointermove", onMove);
      thumb.removeEventListener("pointerup", onEnd);
      thumb.removeEventListener("pointercancel", onEnd);
    };
    thumb.addEventListener("pointermove", onMove);
    thumb.addEventListener("pointerup", onEnd);
    thumb.addEventListener("pointercancel", onEnd);
  };

  const onTrackPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || event.target === thumb) return;
    event.preventDefault();
    scrollToThumbCenter(event.clientX);
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const step = event.shiftKey ? scroller.clientWidth : 40;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      scroller.scrollLeft -= step;
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      scroller.scrollLeft += step;
    } else if (event.key === "Home") {
      event.preventDefault();
      scroller.scrollLeft = 0;
    } else if (event.key === "End") {
      event.preventDefault();
      scroller.scrollLeft = scroller.scrollWidth;
    }
  };

  thumb.addEventListener("pointerdown", onThumbPointerDown);
  track.addEventListener("pointerdown", onTrackPointerDown);
  bar.addEventListener("keydown", onKeyDown);
  scroller.addEventListener("scroll", update, { passive: true });
  const observer =
    typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => update()) : null;
  observer?.observe(scroller);
  observer?.observe(track);
  const content = scroller.firstElementChild;
  if (content) observer?.observe(content);
  update();

  return {
    update,
    destroy(): void {
      observer?.disconnect();
      scroller.removeEventListener("scroll", update);
      bar.remove();
    },
  };
}
