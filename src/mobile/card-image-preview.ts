/**
 * Vista previa de imágenes de una tarjeta en Mobile: zoom, máscaras de oclusión,
 * arrastre y resolución de la URL de imagen (con caché por fuente).
 * Extraída de `review-app.ts`.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { join } from "@tauri-apps/api/path";
import {
  appendOcclusionMasks,
  selectOcclusionMasks,
} from "../editor/image-occlusion";
import {
  isRemoteImageSource,
  resolveAllowedRemoteImageUrl,
} from "../editor/url-safety";
import { getWebAttachmentUrl } from "../services/web-attachments";
import { isSafVaultRoot } from "../store/vault";
import type { Flashcard } from "../types";
import { createImageBlobUrl, decodeImageSource } from "../views/image-source";
import { MOBILE_ICONS } from "./mobile-icons";

/**
 * ¿Es una URL segura para `img.src`? Se permiten rutas locales sin esquema,
 * `http(s)`, `blob:`, `asset:`, `tauri:` y `data:` de imagen. Se descartan
 * `javascript:`, `vbscript:` y `data:` que no sea imagen (los esquemas con
 * riesgo de ejecución si algún día cambia el elemento destino).
 */
export function isSafeImageUrl(value: string): boolean {
  const url = value.trim();
  if (!url) return false;
  if (/^[a-z]:[\\/]/i.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url)) return true;
  if (/^data:/i.test(url)) return /^data:image\//i.test(url);
  return /^(?:https?|blob|asset|tauri):/i.test(url);
}

/** Asigna la fuente solo si pasa la validación de esquema. */
function setImageSource(image: HTMLImageElement, url: string): void {
  if (isSafeImageUrl(url)) image.src = url;
}

export class CardImagePreview {
  private readonly imageUrls = new Map<string, string>();
  private readonly imageFallbackUrls = new Map<string, string>();

  constructor(private readonly getActiveRootPath: () => string | null) {}

  /** Vista previa de la imagen de una tarjeta (oclusión incluida). */
  create(card: Flashcard, revealed: boolean): HTMLDivElement {
    const viewport = document.createElement("div");
    viewport.className = "mobile-image-viewport";

    const imageRow = document.createElement("div");
    imageRow.className = "mobile-image-row";
    viewport.appendChild(imageRow);

    const scroller = document.createElement("div");
    scroller.className = "mobile-image-scroller";
    imageRow.appendChild(scroller);

    const preview = document.createElement("div");
    preview.className = "mobile-image-preview";
    scroller.appendChild(preview);

    // Zoom de repaso: la imagen y la capa de máscaras escalan en la misma
    // proporción (las máscaras son fracciones del tamaño del dibujo), así
    // que siguen tapando el cloze en cualquier aumento.
    let zoom = 1;
    let baseHeight: number | null = null;
    const ZOOM_MIN = 1;
    const ZOOM_MAX = 4;
    const ZOOM_STEP = 0.25;

    const zoomLabel = document.createElement("output");
    zoomLabel.className = "mobile-image-zoom-value";
    const zoomOutButton = document.createElement("button");
    zoomOutButton.type = "button";
    zoomOutButton.className = "mobile-image-zoom-button";
    zoomOutButton.title = "Reducir";
    zoomOutButton.innerHTML = MOBILE_ICONS.minus;
    zoomOutButton.disabled = true;
    const zoomInButton = document.createElement("button");
    zoomInButton.type = "button";
    zoomInButton.className = "mobile-image-zoom-button";
    zoomInButton.title = "Ampliar";
    zoomInButton.innerHTML = MOBILE_ICONS.plus;
    zoomInButton.disabled = true;

    const zoomWrap = document.createElement("div");
    zoomWrap.className = "mobile-image-zoom-controls";
    zoomWrap.append(zoomOutButton, zoomLabel, zoomInButton);
    // Arranque desactivado: los botones solo se activan cuando la imagen
    // carga de verdad (con error o pendiente no hay nada que ampliar).
    zoomWrap.hidden = true;

    const image = document.createElement("img");
    image.alt = "Imagen de la tarjeta";
    image.decoding = "async";
    preview.appendChild(image);

    const applyZoom = (next: number): void => {
      zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
      zoomLabel.innerText = `${Math.round(zoom * 100)}%`;
      if (zoom === 1) {
        image.style.removeProperty("height");
        image.style.removeProperty("max-height");
        image.style.removeProperty("max-width");
        preview.style.removeProperty("max-width");
        viewport.classList.toggle("is-zoomed", false);
        zoomInButton.disabled = true;
        zoomOutButton.disabled = false;
      } else if (baseHeight !== null && baseHeight > 0) {
        image.style.maxHeight = "none";
        image.style.maxWidth = "none";
        image.style.height = `${Math.round(baseHeight * zoom)}px`;
        preview.style.maxWidth = "none";
        viewport.classList.toggle("is-zoomed", true);
        zoomInButton.disabled = zoom >= ZOOM_MAX;
        zoomOutButton.disabled = zoom <= ZOOM_MIN;
      }
    };

    const allRegions = card.occlusionAllRegions?.length
      ? card.occlusionAllRegions
      : card.imageOcclusions?.length
        ? card.imageOcclusions
        : card.imageOcclusion
          ? [card.imageOcclusion]
          : [];
    const visibleMasks = selectOcclusionMasks(
      allRegions,
      card.imageOcclusion,
      card.occlusionMode ?? "hide-one",
      revealed
    );

    const layer = document.createElement("div");
    layer.className = "mobile-image-mask-layer";
    preview.appendChild(layer);

    image.addEventListener("load", () => {
      layer.replaceChildren();
      if (visibleMasks.length > 0) {
        appendOcclusionMasks(
          layer,
          visibleMasks,
          image,
          "image-occlusion-mask",
          revealed ? undefined : (card.imageOcclusions?.length ? card.imageOcclusions : card.imageOcclusion),
          // La capa se estira con la imagen: el zoom mantiene las máscaras
          // alineadas con su zona.
          true
        );
      }
      baseHeight = image.clientHeight;
      zoomWrap.hidden = false;
      zoomInButton.disabled = false;
      if (zoom !== 1) applyZoom(zoom);
    }, { once: true });
    image.addEventListener("error", () => {
      preview.classList.add("has-error");
      const error = document.createElement("p");
      error.className = "mobile-image-error";
      error.textContent = "No se pudo cargar la imagen de esta tarjeta.";
      preview.appendChild(error);
    }, { once: true });

    zoomInButton.addEventListener("click", () => applyZoom(zoom + ZOOM_STEP));
    zoomOutButton.addEventListener("click", () => applyZoom(zoom - ZOOM_STEP));
    zoomLabel.addEventListener("dblclick", () => applyZoom(1));

    // Pan por arrastre cuando el zoom saca parte de la imagen del contenedor.
    viewport.addEventListener("pointerdown", (event) => {
      if (!viewport.classList.contains("is-zoomed")) return;
      if (scroller.scrollWidth <= scroller.clientWidth && scroller.scrollHeight <= scroller.clientHeight) return;
      const startLeft = scroller.scrollLeft;
      const startTop = scroller.scrollTop;
      const startX = event.clientX;
      const startY = event.clientY;
      viewport.classList.add("is-panning");
      viewport.setPointerCapture(event.pointerId);
      const onMove = (moveEvent: PointerEvent): void => {
        moveEvent.preventDefault();
        scroller.scrollLeft = startLeft + startX - moveEvent.clientX;
        scroller.scrollTop = startTop + startY - moveEvent.clientY;
      };
      const onEnd = (): void => {
        viewport.classList.remove("is-panning");
        viewport.removeEventListener("pointermove", onMove);
        viewport.removeEventListener("pointerup", onEnd);
        viewport.removeEventListener("pointercancel", onEnd);
      };
      viewport.addEventListener("pointermove", onMove);
      viewport.addEventListener("pointerup", onEnd);
      viewport.addEventListener("pointercancel", onEnd);
    });

    imageRow.appendChild(zoomWrap);

    void this.resolveImageUrl(card.imageSource)
      .then((url) => {
        if (url) setImageSource(image, url);
        else preview.classList.add("has-error");
      })
      .catch((error: unknown) => {
        console.error("No se pudo resolver la imagen de la tarjeta:", error);
        preview.classList.add("has-error");
      });

    return viewport;
  }

  /** Resuelve las imágenes de los bullets hijos de una flashcard. */
  hydrate(container: HTMLElement | null): void {
    if (!container) return;
    for (const image of Array.from(container.querySelectorAll<HTMLImageElement>("img[data-image-source]"))) {
      const source = image.dataset.imageSource;
      if (!source) continue;
      void this.resolveImageUrl(source).then(
        (url) => { if (url) setImageSource(image, url); },
        (error: unknown) => console.debug("No se pudo cargar una imagen de la tarjeta:", source, error)
      );
    }
  }

  /**
   * Comprueba que una URL de imagen carga de verdad. En algunos equipos la
   * URL del protocolo `asset:` no está disponible aunque `resolve_image_path`
   * sí devuelva la ruta canónica; en ese caso hay que caer a la lectura nativa
   * por IPC (igual que hace `resolveDisplayImageUrl` en escritorio).
   */
  async resolveImageUrl(source?: string): Promise<string | null> {
    if (!source) return null;
    const remoteUrl = resolveAllowedRemoteImageUrl(source);
    if (remoteUrl) return remoteUrl;
    if (
      isRemoteImageSource(source) ||
      /^(?:data:|blob:|[a-z][a-z0-9+.-]*:)/i.test(source) && !/^[a-z]:[\\/]/i.test(source)
    ) {
      return null;
    }

    const cached = this.imageUrls.get(source);
    if (cached) return cached;
    const cachedFallback = this.imageFallbackUrls.get(source);
    if (cachedFallback) return cachedFallback;

    // Si los escapes URI no son válidos se conserva la ruta literal.
    const decoded = decodeImageSource(source);

    if (!isTauri()) {
      // Modo web (sin Tauri): los adjuntos `assets/…` se guardan como blobs en
      // IndexedDB; resolver a URL de objeto cargable (como hace escritorio).
      // Antes se devolvía `decoded` crudo y la imagen (y la oclusión) no cargaba.
      const webUrl = await getWebAttachmentUrl(decoded);
      if (webUrl) return webUrl;
      const cachedWeb = this.imageUrls.get(source);
      if (cachedWeb) return cachedWeb;
      this.imageUrls.set(source, decoded);
      return decoded;
    }

    const root = this.getActiveRootPath();
    if (isSafVaultRoot(root)) {
      // SAF no tiene rutas de filesystem: el backend resuelve el document URI.
      const relative = decoded.replace(/^\.\//, "").replace(/\\/g, "/");
      try {
        const bytes = await invoke<number[]>("read_image_data", { source: relative });
        const extension = decoded.split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase() || "png";
        const url = createImageBlobUrl(bytes, extension);
        this.imageFallbackUrls.set(source, url);
        return url;
      } catch (error) {
        console.error("No se pudo leer la imagen SAF de la tarjeta:", error);
        return null;
      }
    }

    const absolute = /^(?:\/|[a-z]:[\\/])/i.test(decoded)
      ? decoded
      : root
        ? await join(root, decoded.replace(/^\.\//, "").replace(/\\/g, "/"))
        : decoded;

    // Tauri (p. ej. Linux/WebKitGTK) puede responder 403 a `asset://`. El
    // probe `<img>` (`imageUrlLoads`) dispara un `[Error] 403` nativo en
    // consola y siempre cae al fallback; se omite el ruido. `read_image_data`
    // (Rust, `resolve_vault_path`) siempre lee el archivo → `blob:` fiable.
    try {
      const bytes = await invoke<number[]>("read_image_data", { source: absolute });
      const extension = decoded.split(/[?#]/, 1)[0].split(".").pop()?.toLowerCase() || "png";
      const url = createImageBlobUrl(bytes, extension);
      this.imageFallbackUrls.set(source, url);
      return url;
    } catch (error) {
      console.error("No se pudo leer la imagen de la tarjeta:", error);
      return null;
    }
  }
}
