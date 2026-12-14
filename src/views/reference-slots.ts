/**
 * Ranura del panel de referencias: cabecera, buscador de nota y vista/edición
 * del contenido. Se extrajo de `desktop.ts` con un `Host` explícito para no
 * depender del estado global del editor.
 */
import type { PageData } from "../types";
import { createReferenceNotePicker } from "./reference-note-picker";

export interface ReferenceSlotHost {
  translate(text: string): string;
  getPages(): PageData[];
  getPageByTitle(title: string): PageData | undefined;
  displayTitle(page: PageData): string;
  language(): string;
  /** Nota abierta en el editor: no se ofrece como referencia. */
  excludeTitle(): string;
  ensurePageLoaded(page: PageData): Promise<unknown>;
  /** Pinta los bloques de la nota en el contenedor dado. */
  renderBlocks(container: HTMLElement, page: PageData): void;
  /** Título guardado actualmente en la ranura. */
  currentTitleAt(index: number): string | undefined;
  isPaneVisible(): boolean;
  onRemove(index: number): void;
  onSelect(index: number, title: string): void;
  /** Vuelve a pintar las ranuras (p. ej. tras rehidratar la nota). */
  onReload(): void;
}

export function createReferenceSlot(
  index: number,
  selectedTitle: string,
  host: ReferenceSlotHost
): HTMLElement {
  const { translate } = host;
  const slot = document.createElement("section");
  slot.className = "reference-slot";
  slot.dataset.referenceIndex = String(index);
  slot.setAttribute("aria-label", `${translate("Nota de referencia")} ${index + 1}`);

  const header = document.createElement("header");
  header.className = "reference-slot-header";

  const label = document.createElement("span");
  label.className = "reference-slot-label";
  label.textContent = `${translate("Referencia")} ${index + 1}`;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn-icon reference-slot-remove";
  remove.title = translate("Quitar nota de referencia");
  remove.setAttribute("aria-label", translate("Quitar nota de referencia"));
  remove.textContent = "×";
  remove.addEventListener("click", () => host.onRemove(index));

  header.append(label);

  // La × vive en la misma línea que el buscador, no en la cabecera.
  const picker = createReferenceNotePicker({
    pages: () => host.getPages(),
    getPageByTitle: (title) => host.getPageByTitle(title),
    displayTitle: host.displayTitle,
    translate,
    language: host.language,
    excludeTitle: host.excludeTitle(),
    selectedTitle,
    actions: [remove],
    onSelect: (title) => host.onSelect(index, title),
  });

  const body = document.createElement("div");
  body.className = "reference-slot-body";

  const page = selectedTitle ? host.getPageByTitle(selectedTitle) : null;
  if (!selectedTitle) {
    const empty = document.createElement("div");
    empty.className = "reference-pane-empty";
    empty.textContent = translate("Busca y elige una nota para verla aquí.");
    body.appendChild(empty);
  } else if (!page) {
    const missing = document.createElement("div");
    missing.className = "reference-pane-empty";
    missing.textContent = translate("Esta nota ya no existe en la bóveda.");
    body.appendChild(missing);
  } else {
    const pageBody = document.createElement("div");
    pageBody.className = "reference-page";
    host.renderBlocks(pageBody, page);
    if (pageBody.childElementCount === 0) {
      const empty = document.createElement("div");
      empty.className = "reference-pane-empty";
      empty.textContent = translate("Esta nota no tiene contenido.");
      body.appendChild(empty);
    } else {
      body.appendChild(pageBody);
    }
  }

  // En arranque metadata-only los bloques pueden no estar residentes: sin
  // esta rehidratación, la referencia se vería vacía.
  if (page && page.blocksLoaded === false) {
    void host
      .ensurePageLoaded(page)
      .then(() => {
        if (host.currentTitleAt(index) === selectedTitle && host.isPaneVisible()) {
          host.onReload();
        }
      })
      .catch((error: unknown) => {
        console.error("No se pudo cargar la nota de referencia:", error);
      });
  }

  slot.append(header, picker, body);
  return slot;
}
