/**
 * Buscador de notas para una ranura del panel de referencias.
 *
 * Se extrajo de `desktop.ts` con un contrato explícito (`ReferenceNotePickerOptions`)
 * para poder probar la coincidencia sin DOM y reutilizarlo en otras superficies.
 */
import { fold } from "../store/content-search";
import type { PageData } from "../types";

/** Resultados montados por tanda: una bóveda grande no crea miles de botones. */
export const REFERENCE_RESULTS_CHUNK = 20;

export interface ReferenceNotePickerOptions {
  pages(): readonly PageData[];
  getPageByTitle(title: string): PageData | undefined;
  displayTitle(page: PageData): string;
  translate(text: string): string;
  language(): string;
  /** Nota abierta en el editor: no se ofrece como referencia. */
  excludeTitle: string;
  selectedTitle: string;
  /** Controles extra que se añaden a la fila del buscador (p. ej. la ×). */
  actions?: HTMLElement[];
  onSelect(title: string): void;
}

/**
 * Notas que coinciden con todos los tokens de la consulta, sin distinguir
 * mayúsculas ni acentos. Con la consulta vacía devuelve todas.
 */
export function referencePageMatches(
  query: string,
  pages: readonly PageData[],
  displayTitle: (page: PageData) => string = (page) => page.title
): PageData[] {
  const tokens = fold(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...pages];
  return pages.filter((page) => {
    const haystack = fold(`${displayTitle(page)}\u0000${page.title}\u0000${page.path}`);
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Crea el buscador de una ranura de referencia con resultados filtrados. */
export function createReferenceNotePicker(options: ReferenceNotePickerOptions): HTMLElement {
  const { translate } = options;
  const picker = document.createElement("div");
  picker.className = "reference-note-picker";

  // El valor guardado es el título interno; en el buscador mostramos el mismo
  // título legible que aparece en la lista (p. ej. la fecha de un diario).
  const selectedPage = options.selectedTitle
    ? options.getPageByTitle(options.selectedTitle)
    : undefined;
  const selectedDisplayTitle = selectedPage
    ? options.displayTitle(selectedPage)
    : options.selectedTitle;

  const search = document.createElement("div");
  search.className = "reference-note-search";

  const icon = document.createElement("span");
  icon.className = "reference-note-search-icon";
  icon.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';

  const input = document.createElement("input");
  input.type = "search";
  input.className = "reference-note-search-input";
  input.placeholder = translate("Buscar nota de referencia…");
  input.setAttribute("aria-label", translate("Buscar nota de referencia"));
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = selectedDisplayTitle;
  if (selectedDisplayTitle) input.title = selectedDisplayTitle;

  const results = document.createElement("div");
  results.className = "reference-note-results";
  results.setAttribute("role", "listbox");
  results.hidden = true;

  const pageChoices = (): PageData[] =>
    options
      .pages()
      .filter((page) => page.title !== options.excludeTitle)
      .slice()
      .sort((left, right) =>
        options
          .displayTitle(left)
          .localeCompare(options.displayTitle(right), options.language(), {
            numeric: true,
            sensitivity: "base",
          })
      );

  // La ranura recorta su contenido: limitar la altura de la lista al espacio
  // real evita que las últimas opciones queden fuera de la vista.
  const fitResultsToSlot = (): void => {
    const slot = picker.closest(".reference-slot");
    const top = results.getBoundingClientRect().top;
    const bottom = slot ? slot.getBoundingClientRect().bottom : window.innerHeight;
    const available = bottom - top - 8;
    results.style.maxHeight = `${Math.max(72, Math.min(230, available))}px`;
  };

  let activeChoices: PageData[] = [];

  const hideResults = (): void => {
    results.hidden = true;
    results.replaceChildren();
  };

  const choose = (title: string): void => {
    hideResults();
    const page = options.getPageByTitle(title);
    const displayTitle = page ? options.displayTitle(page) : title;
    input.value = displayTitle;
    input.title = displayTitle;
    options.onSelect(title);
  };

  const renderResults = (query: string): void => {
    activeChoices = referencePageMatches(query, pageChoices(), options.displayTitle);
    results.replaceChildren();
    if (activeChoices.length === 0) {
      const empty = document.createElement("div");
      empty.className = "reference-note-results-empty";
      empty.textContent = translate("No hay notas coincidentes.");
      results.appendChild(empty);
      results.hidden = false;
      fitResultsToSlot();
      return;
    }

    // Solo se monta un trozo de la lista: con vaults grandes crear un botón
    // por nota congelaba la interfaz al enfocar el buscador.
    const createOption = (page: PageData): HTMLButtonElement => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = "reference-note-option";
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(page.title === options.selectedTitle));
      const label = document.createElement("span");
      label.className = "reference-note-option-title";
      label.textContent = options.displayTitle(page);
      const meta = document.createElement("span");
      meta.className = "reference-note-option-meta";
      meta.textContent = page.isJournal ? translate("Diario") : translate("Página");
      option.append(label, meta);
      // `pointerdown` evita que el blur del input cierre la lista antes del clic.
      option.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        choose(page.title);
      });
      return option;
    };

    let shown = 0;
    const appendChunk = (): void => {
      const more = results.querySelector<HTMLButtonElement>(".reference-note-more");
      if (more) more.remove();
      const chunk = activeChoices.slice(shown, shown + REFERENCE_RESULTS_CHUNK);
      chunk.forEach((page) => results.appendChild(createOption(page)));
      shown += chunk.length;
      if (shown < activeChoices.length) {
        const moreButton = document.createElement("button");
        moreButton.type = "button";
        moreButton.className = "reference-note-more";
        moreButton.textContent = translate("Mostrar más") +
          ` (${activeChoices.length - shown})`;
        moreButton.addEventListener("pointerdown", (event) => event.preventDefault());
        moreButton.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          appendChunk();
          fitResultsToSlot();
        });
        results.appendChild(moreButton);
      }
    };
    appendChunk();
    results.hidden = false;
    fitResultsToSlot();
  };

  let searchDebounce: number | null = null;
  input.addEventListener("focus", () => {
    if (selectedDisplayTitle && input.value === selectedDisplayTitle) input.select();
    renderResults("");
  });
  input.addEventListener("input", () => {
    if (searchDebounce !== null) window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => renderResults(input.value), 120);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      const first = activeChoices[0];
      if (first && !results.hidden) choose(first.title);
    } else if (event.key === "Escape") {
      hideResults();
      input.value = selectedDisplayTitle;
      input.title = selectedDisplayTitle;
      input.blur();
    }
  });
  input.addEventListener("blur", () => {
    window.setTimeout(hideResults, 120);
  });

  search.append(icon, input, ...(options.actions ?? []));
  picker.append(search, results);
  return picker;
}
