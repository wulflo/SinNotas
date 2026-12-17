/**
 * Apertura y cierre de la hoja del editor de página de Mobile.
 * Extraída de `review-app.ts`.
 */
import type { PageData } from "../types";
import { applyNoteListNumbering } from "./page-blocks";
import { readListMarkerStyle, writeListMarkerStyle } from "../views/list-numbering";

export interface PageEditorRefs {
  pageSheet: HTMLElement;
  pageTitle: HTMLInputElement;
  pageBlocks: HTMLElement;
  /** Botón que alterna bullets ↔ lista numerada. */
  pageListToggle: HTMLButtonElement;
}

export interface PageEditorHost {
  setEditingId(id: string | null): void;
  clearImageSizes(): void;
  /** Pinta el árbol de bloques de la nota en el contenedor. */
  renderBlocks(container: HTMLElement, page: PageData): void;
  /** Renombra la nota con el valor actual del campo de título. */
  rename(): Promise<void>;
  /** Vuelca las escrituras pendientes antes de cerrar. */
  flush(): Promise<void>;
  /** Repinta la sección activa tras cerrar. */
  refreshSection(): void;
  syncOverlayState(): void;
}

export function openPageEditor(
  page: PageData,
  refs: PageEditorRefs,
  host: PageEditorHost
): void {
  host.setEditingId(page.id);
  // Renombrar nota (título = nombre de archivo; `vault.renamePage` valida).
  refs.pageTitle.value = page.title;
  refs.pageTitle.onblur = () => {
    void host.rename();
  };
  refs.pageTitle.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      refs.pageTitle.blur();
    }
  };
  refs.pageBlocks.replaceChildren();
  host.renderBlocks(refs.pageBlocks, page);

  const syncListToggle = (): void => {
    refs.pageListToggle.setAttribute(
      "aria-pressed",
      String(readListMarkerStyle() === "ordered")
    );
  };
  applyNoteListNumbering(refs.pageBlocks, page.blocks, readListMarkerStyle());
  syncListToggle();
  refs.pageListToggle.onclick = () => {
    const next = readListMarkerStyle() === "ordered" ? "bullets" : "ordered";
    writeListMarkerStyle(next);
    applyNoteListNumbering(refs.pageBlocks, page.blocks, next);
    syncListToggle();
  };

  refs.pageSheet.hidden = false;
  host.syncOverlayState();
}

export function closePageEditor(refs: PageEditorRefs, host: PageEditorHost): void {
  refs.pageTitle.blur();
  // La edición vive en un guardado diferido: vaciarlo al cerrar evita que un
  // cambio de app inmediato recargue desde disco antes de que se escriba.
  void host.flush();
  refs.pageSheet.hidden = true;
  refs.pageListToggle.onclick = null;
  host.setEditingId(null);
  host.clearImageSizes();
  host.refreshSection();
  host.syncOverlayState();
}
