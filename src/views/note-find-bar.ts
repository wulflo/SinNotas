/**
 * Buscador dentro de la nota (Ctrl/Cmd+F): coincidencias, navegación,
 * reemplazo y opciones. Se extrajo de `desktop.ts` como controlador con un
 * `Host` explícito; la barra vive en `index.html`.
 */
import { createTextRange } from "../editor/content-editable";
import {
  findMatchesInBlocks,
  replaceMatchesInBlocks,
  type NoteMatch,
} from "../editor/note-search";
import { translate } from "../i18n";
import { locateMatch } from "../store/content-search";
import type { PageData } from "../types";

/**
 * Ajusta el scroll del contenedor scrollable más cercano para centrar el
 * rango dado en la ventana. Útil cuando el bloque completo es mucho más
 * alto que el rango del match: `scrollIntoView` sobre el bloque entero
 * mostraría otra parte del contenido.
 */
export function scrollRangeIntoView(
  container: HTMLElement,
  range: Range,
  behavior: ScrollBehavior
): void {
  const rects = range.getClientRects();
  if (!rects.length) return;
  const rect = rects[0];
  if (rect.top === 0 && rect.bottom === 0) return;
  let scroller: HTMLElement | null = null;
  let node: HTMLElement | null = container;
  while (node) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) {
      scroller = node;
      break;
    }
    node = node.parentElement;
  }
  if (!scroller) return;
  const scrollerRect = scroller.getBoundingClientRect();
  const delta = (rect.top + rect.height / 2) - (scrollerRect.top + scrollerRect.height / 2);
  scroller.scrollTo({ top: scroller.scrollTop + delta, behavior });
}

export interface NoteFindHost {
  getPage(): PageData;
  getBlocksContainer(): HTMLElement;
  /** La búsqueda interna solo tiene sentido si el editor está visible. */
  isAvailable(): boolean;
  /** Expande ancestros colapsados; true si cambió el DOM. */
  expandAncestors(page: PageData, blockId: string): boolean;
  renderBlocks(): void;
  savePage(page: PageData): Promise<void>;
  showToast(message: string): void;
}

export interface NoteFindController {
  open(): void;
  close(restoreFocus?: boolean): void;
  /** Re-ejecuta la búsqueda si la barra sigue abierta (tras re-render). */
  refresh(): void;
  isAvailable(): boolean;
  isOpen(): boolean;
}

export function initNoteFindBar(host: NoteFindHost): NoteFindController {
  const bar = document.getElementById("note-find-bar") as HTMLDivElement | null;
  const input = document.getElementById("note-find-input") as HTMLInputElement | null;
  const replaceInput = document.getElementById("note-find-replace-input") as HTMLInputElement | null;
  const count = document.getElementById("note-find-count") as HTMLSpanElement | null;
  const prev = document.getElementById("btn-note-find-prev") as HTMLButtonElement | null;
  const next = document.getElementById("btn-note-find-next") as HTMLButtonElement | null;
  const closeButton = document.getElementById("btn-note-find-close") as HTMLButtonElement | null;
  const openButton = document.getElementById("btn-note-find-open") as HTMLButtonElement | null;
  const replaceButton = document.getElementById("btn-note-find-replace") as HTMLButtonElement | null;
  const replaceAllButton = document.getElementById("btn-note-find-replace-all") as HTMLButtonElement | null;
  const caseButton = document.getElementById("btn-note-find-case") as HTMLButtonElement | null;
  const wordButton = document.getElementById("btn-note-find-word") as HTMLButtonElement | null;

  let matches: NoteMatch[] = [];
  let index = -1;
  let query = "";
  let debounce: number | null = null;
  let previousFocus: HTMLElement | null = null;
  let usedNativeSelection = false;
  const options = { caseSensitive: false, wholeWord: false };

  const updateCount = (): void => {
    if (!count) return;
    count.textContent = matches.length === 0 ? "0/0" : `${index + 1}/${matches.length}`;
    const hasMatches = matches.length > 0;
    if (replaceButton) replaceButton.disabled = !hasMatches;
    if (replaceAllButton) replaceAllButton.disabled = !hasMatches;
  };

  /** Borra el resaltado nativo o de la Highlight API sin tocar el contenido. */
  const clearHighlight = (): void => {
    const highlights = (CSS as unknown as { highlights?: Map<string, unknown> } | undefined)
      ?.highlights;
    highlights?.delete("note-find-active");
    if (usedNativeSelection) {
      window.getSelection()?.removeAllRanges();
      usedNativeSelection = false;
    }
    host
      .getBlocksContainer()
      .querySelectorAll<HTMLElement>(".note-find-current")
      .forEach((item) => item.classList.remove("note-find-current"));
  };

  /**
   * La Highlight API pinta el rango sin mover el foco (el usuario sigue
   * escribiendo en la barra). Si el WebView no la soporta se usa una selección
   * nativa como respaldo.
   */
  const setHighlight = (range: Range): void => {
    const HighlightCtor = (window as unknown as { Highlight?: new (range: Range) => unknown })
      .Highlight;
    const highlights = (CSS as unknown as { highlights?: Map<string, unknown> } | undefined)
      ?.highlights;
    if (typeof HighlightCtor === "function" && highlights) {
      highlights.set("note-find-active", new HighlightCtor(range));
      return;
    }
    const selection = window.getSelection();
    if (!selection) return;
    selection.removeAllRanges();
    selection.addRange(range);
    usedNativeSelection = true;
  };

  const showMatch = (target: number): void => {
    const match = matches[target];
    if (!match) return;
    index = target;
    clearHighlight();
    const page = host.getPage();

    // Un bullet dentro de un padre colapsado no existe en el DOM: se expande y
    // se repinta antes de buscar su editor.
    if (host.expandAncestors(page, match.blockId)) host.renderBlocks();

    const item = host
      .getBlocksContainer()
      .querySelector<HTMLElement>(`.block-item[data-id="${CSS.escape(match.blockId)}"]`);
    if (!item) {
      updateCount();
      return;
    }

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const behavior = reduced ? "auto" : "smooth";

    const editor = item.querySelector<HTMLElement>(".block-editor");
    const range = editor
      ? locateMatch(editor.textContent || "", query, match.start, match.end - match.start)
      : null;

    // Mantener el foco en la barra permite pulsar Enter para seguir saltando.
    input?.focus({ preventScroll: true });
    if (editor && range) {
      const domRange = createTextRange(editor, range.start, range.end);
      if (domRange) {
        setHighlight(domRange);
        // El bloque completo puede ser muy alto; se ajusta el scroll para
        // centrar el rango del match, no el bloque entero.
        scrollRangeIntoView(host.getBlocksContainer(), domRange, behavior);
      }
    } else {
      item.scrollIntoView({ behavior, block: "center" });
    }
    item.classList.add("note-find-current");
    updateCount();
  };

  const run = (resetIndex = true): void => {
    if (!bar || bar.hidden || !input) return;
    query = input.value;
    matches = query ? findMatchesInBlocks(host.getPage().blocks, query, options) : [];
    clearHighlight();
    if (matches.length === 0) {
      index = -1;
      updateCount();
      return;
    }
    index = resetIndex || index < 0 ? 0 : Math.min(index, matches.length - 1);
    showMatch(index);
  };

  const move = (delta: number): void => {
    if (matches.length === 0) return;
    showMatch((index + delta + matches.length) % matches.length);
  };

  const replace = (all: boolean): void => {
    if (!bar || bar.hidden || !replaceInput) return;
    // Si hay una búsqueda pendiente del debounce, se resuelve antes de reemplazar
    // para no usar coincidencias de la consulta anterior.
    if (input && input.value !== query) {
      if (debounce !== null) {
        window.clearTimeout(debounce);
        debounce = null;
      }
      run(true);
    }
    if (matches.length === 0) return;
    const replacement = replaceInput.value;
    const targets = all ? [...matches] : matches[index] ? [matches[index]] : [];
    if (targets.length === 0) return;
    const page = host.getPage();
    const result = replaceMatchesInBlocks(page.blocks, targets, replacement);
    if (result.replaced === 0) return;
    page.blocks = result.blocks;
    void host
      .savePage(page)
      .then(() => {
        host.renderBlocks();
        // En «reemplazar uno» el índice se conserva y salta a la siguiente.
        run(all);
        host.showToast(`${translate("Reemplazos aplicados:")} ${result.replaced}`);
      })
      .catch((error: unknown) => {
        console.error("No se pudieron reemplazar las coincidencias:", error);
        host.showToast(translate("No se pudieron reemplazar las coincidencias."));
      });
  };

  const open = (): void => {
    if (!bar || !input || !host.isAvailable()) return;
    if (!bar.hidden) {
      // Ya estaba abierta: no sustituir el foco previo por el propio input y
      // conservar la coincidencia actual en vez de saltar a la primera.
      input.focus();
      input.select();
      run(false);
      return;
    }
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
      const anchor = selection.anchorNode;
      const selected = selection.toString();
      if (
        anchor &&
        host.getBlocksContainer().contains(anchor) &&
        selected.length > 0 &&
        selected.length <= 120 &&
        !selected.includes("\n")
      ) {
        input.value = selected;
      }
    }

    bar.hidden = false;
    input.focus();
    input.select();
    run(true);
  };

  const close = (restoreFocus = true): void => {
    if (!bar || bar.hidden) return;
    if (debounce !== null) {
      window.clearTimeout(debounce);
      debounce = null;
    }
    bar.hidden = true;
    clearHighlight();
    matches = [];
    index = -1;
    query = "";
    // Deja el contador y los botones de reemplazo en su estado real al cerrar.
    updateCount();

    if (restoreFocus) {
      const target =
        previousFocus && previousFocus !== input && previousFocus.isConnected
          ? previousFocus
          : host.getBlocksContainer().querySelector<HTMLElement>(".block-editor");
      target?.focus({ preventScroll: true });
    }
    previousFocus = null;
  };

  input?.addEventListener("input", () => {
    if (debounce !== null) window.clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      debounce = null;
      run(true);
    }, 120);
  });

  input?.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      move(event.shiftKey ? -1 : 1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      move(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      move(-1);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  bar?.addEventListener("keydown", (event: KeyboardEvent) => {
    // Evita que Enter/Escape lleguen a los atajos globales del editor.
    if (event.key === "Enter" || event.key === "Escape") event.stopPropagation();
  });

  prev?.addEventListener("click", () => move(-1));
  next?.addEventListener("click", () => move(1));
  closeButton?.addEventListener("click", () => close());
  openButton?.addEventListener("click", () => open());

  const toggleOption = (
    button: HTMLButtonElement | null,
    key: "caseSensitive" | "wholeWord"
  ): void => {
    if (!button) return;
    const pressed = button.getAttribute("aria-pressed") === "true";
    button.setAttribute("aria-pressed", String(!pressed));
    options[key] = !pressed;
    run(true);
  };
  replaceButton?.addEventListener("click", () => replace(false));
  replaceAllButton?.addEventListener("click", () => replace(true));
  caseButton?.addEventListener("click", () => toggleOption(caseButton, "caseSensitive"));
  wordButton?.addEventListener("click", () => toggleOption(wordButton, "wholeWord"));
  replaceInput?.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      replace(false);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });

  return {
    open,
    close,
    refresh: () => {
      if (bar && !bar.hidden) run(true);
    },
    isAvailable: () => host.isAvailable(),
    isOpen: () => Boolean(bar && !bar.hidden),
  };
}
