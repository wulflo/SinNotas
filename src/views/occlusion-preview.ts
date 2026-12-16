/**
 * Vista previa de una tarjeta de oclusión de imagen durante el repaso:
 * imagen con su capa de máscaras, zoom y pan.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para no depender del
 * estado global del editor principal.
 */
import type { Flashcard } from "../types";
import { appendOcclusionMasks, selectOcclusionMasks } from "../editor/image-occlusion";
import {
  OCCLUSION_ZOOM_MAX,
  OCCLUSION_ZOOM_MIN,
  OCCLUSION_ZOOM_STEP,
  clampOcclusionZoom,
} from "./occlusion-zoom";

/** Dependencias que el módulo toma prestadas del arranque de desktop.ts. */
export interface OcclusionPreviewHost {
  /** URL mostrable de la fuente de imagen de una tarjeta. */
  resolveDisplayImageUrl(source: string): Promise<string>;
}

let resolveDisplayImageUrl!: (source: string) => Promise<string>;

export function configureOcclusionPreview(host: OcclusionPreviewHost): void {
  resolveDisplayImageUrl = host.resolveDisplayImageUrl;
}

export function createImageOcclusionPreview(card: Flashcard, revealed: boolean): HTMLDivElement {
  const viewport = document.createElement("div");
  viewport.className = "flashcard-image-viewport";

  const preview = document.createElement("div");
  preview.className = "flashcard-image-preview";
  preview.classList.add("image-block-loading");
  // El desplazamiento del zoom vive en un hijo propio del viewport: así el tope
  // de altura solo limita el área de imagen, los controles de zoom quedan
  // siempre visibles (fuera del área desplazable) y la rueda del WebView puede
  // encadenar al contenedor interno en el eje del gesto.
  const scroller = document.createElement("div");
  scroller.className = "flashcard-image-scroller";
  scroller.appendChild(preview);
  viewport.appendChild(scroller);

  // Zoom de repaso: agranda la imagen y, con ella, la capa SVG de máscaras.
  // Ambas escalan en proporción exacta porque las máscaras se sitúan por
  // fracciones (viewBox normalizado al tamaño con el que se dibujaron), así
  // que siempre tapan el cloze aunque el contenedor crezca.
  const zoomLabel = document.createElement("output");
  zoomLabel.className = "flashcard-image-zoom-value";
  let zoom = 1;
  let baseHeight: number | null = null;

  const zoomWrap = document.createElement("div");
  zoomWrap.className = "flashcard-image-zoom-controls";
  const zoomOutButton = document.createElement("button");
  zoomOutButton.type = "button";
  zoomOutButton.className = "font-option-btn";
  zoomOutButton.title = "Reducir";
  zoomOutButton.textContent = "−";
  const zoomInButton = document.createElement("button");
  zoomInButton.type = "button";
  zoomInButton.className = "font-option-btn";
  zoomInButton.title = "Ampliar";
  zoomInButton.textContent = "+";
  zoomLabel.innerText = "100%";
  zoomWrap.append(zoomOutButton, zoomLabel, zoomInButton);

  const applyZoom = (next: number): void => {
    zoom = clampOcclusionZoom(next);
    zoomLabel.innerText = `${Math.round(zoom * 100)}%`;
    if (zoom === 1) {
      image.style.removeProperty("height");
      image.style.removeProperty("max-height");
      image.style.removeProperty("max-width");
      preview.style.removeProperty("max-width");
      viewport.classList.toggle("is-zoomed", false);
      zoomInButton.disabled = false;
      zoomOutButton.disabled = true;
    } else if (baseHeight !== null && baseHeight > 0) {
      image.style.maxHeight = "none";
      image.style.maxWidth = "none";
      image.style.height = `${Math.round(baseHeight * zoom)}px`;
      preview.style.maxWidth = "none";
      viewport.classList.toggle("is-zoomed", true);
      zoomInButton.disabled = zoom >= OCCLUSION_ZOOM_MAX;
      zoomOutButton.disabled = zoom <= OCCLUSION_ZOOM_MIN;
    }
  };

  const image = document.createElement("img");
  image.alt = "";
  image.decoding = "async";
  image.addEventListener("load", () => {
    preview.classList.remove("image-block-loading", "image-block-load-error");
    baseHeight = image.clientHeight;
    if (zoom !== 1) applyZoom(zoom);
  }, { once: true });
  image.addEventListener("error", () => {
    preview.classList.remove("image-block-loading");
    preview.classList.add("image-block-load-error");
    zoomWrap.hidden = true;
    console.error(`No se pudo cargar la imagen de oclusión para ${card.pageTitle}.`);
  }, { once: true });
  zoomInButton.addEventListener("click", () => applyZoom(zoom + OCCLUSION_ZOOM_STEP));
  zoomOutButton.addEventListener("click", () => applyZoom(zoom - OCCLUSION_ZOOM_STEP));
  zoomLabel.addEventListener("dblclick", () => applyZoom(1));
  zoomOutButton.disabled = true;
  preview.appendChild(image);
  if (card.imageSource) {
    void resolveDisplayImageUrl(card.imageSource).then((url) => {
      image.src = url;
    }).catch((error: unknown) => {
      preview.classList.remove("image-block-loading");
      preview.classList.add("image-block-load-error");
      console.error("No se pudo resolver una imagen de Flashcard:", error);
    });
  }
  if (card.imageOcclusion) {
    const allRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : card.imageOcclusion
          ? [card.imageOcclusion]
          : [];
    // «Ocultar uno» destapa todo al responder; «ocultar todos» deja ocultos
    // los grupos distintos al preguntado (modo de Hide All, Guess One).
    const visibleMasks = selectOcclusionMasks(
      allRegions,
      card.imageOcclusion,
      card.occlusionMode ?? "hide-one",
      revealed
    );
    if (visibleMasks.length === 0) {
      viewport.appendChild(zoomWrap);
      return viewport;
    }
    const layer = document.createElement("div");
    layer.className = "flashcard-image-mask-layer";
    image.addEventListener("load", () => {
      appendOcclusionMasks(
        layer,
        visibleMasks,
        image,
        "image-occlusion-mask",
        revealed ? undefined : (card.imageOcclusions?.length ? card.imageOcclusions : card.imageOcclusion),
        // La capa se estira con la imagen: el zoom y los cambios de ventana
        // mantienen las máscaras alineadas con su zona.
        true
      );
    }, { once: true });
    preview.appendChild(layer);
  }
  // Pan con arrastre cuando el zoom saca parte de la imagen del contenedor.
  scroller.addEventListener("pointerdown", (event) => {
    if (!viewport.classList.contains("is-zoomed") || event.button !== 0) return;
    if (scroller.scrollWidth <= scroller.clientWidth && scroller.scrollHeight <= scroller.clientHeight) return;
    const startLeft = scroller.scrollLeft;
    const startTop = scroller.scrollTop;
    const startX = event.clientX;
    const startY = event.clientY;
    viewport.classList.add("is-panning");
    scroller.setPointerCapture(event.pointerId);
    const onMove = (moveEvent: PointerEvent): void => {
      moveEvent.preventDefault();
      scroller.scrollLeft = startLeft + startX - moveEvent.clientX;
      scroller.scrollTop = startTop + startY - moveEvent.clientY;
    };
    const onEnd = (): void => {
      viewport.classList.remove("is-panning");
      scroller.removeEventListener("pointermove", onMove);
      scroller.removeEventListener("pointerup", onEnd);
      scroller.removeEventListener("pointercancel", onEnd);
    };
    // Los move/up/cancel se retargetizan al elemento capturado: deben ir en el
    // scroller, no en el viewport.
    scroller.addEventListener("pointermove", onMove);
    scroller.addEventListener("pointerup", onEnd);
    scroller.addEventListener("pointercancel", onEnd);
  });
  // Ctrl/rueda + también hace zoom sobre la propia imagen (rueda sola: desplaza
  // el área de imagen internamente).
  scroller.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    applyZoom(zoom + (event.deltaY > 0 ? -OCCLUSION_ZOOM_STEP : OCCLUSION_ZOOM_STEP));
  }, { passive: false });
  viewport.appendChild(zoomWrap);
  return viewport;
}
