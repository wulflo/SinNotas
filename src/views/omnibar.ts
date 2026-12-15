/**
 * Omnibar de la sidebar: búsqueda incremental de títulos, etiquetas y contenido,
 * creación rápida de notas y navegación por teclado.
 *
 * Se extrajo de `desktop.ts` como controlador con un `Host` explícito.
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { expandAncestorsToBlock } from "../editor/tree-engine";
import { translate } from "../i18n";
import { ContentSearchIndex, locateMatch, visibleBlockText, type ContentHit } from "../store/content-search";
import type { VaultVersionView } from "../store/vault";
import type { PageData } from "../types";
import { MENU_CLOSE_MS, motionDuration, replayAnimation } from "../ui/display-menu";
import { selectEditorRange } from "../editor/content-editable";
import { renderMarkdownToHtml } from "../editor/markdown";
import { pageDisplayTitle } from "./journals-view";
import { ensureOmnibarSection, omnibarIcon } from "./omnibar-sections";
import { createRenderedSnippet } from "./snippet-highlight";
import { TAG_RESULTS_LIMIT, TagSearchIndex, type TagMatch } from "./tag-search";

export interface OmnibarHost {
  getPages(): PageData[];
  getVersionView(): VaultVersionView;
  getCurrentPage(): PageData;
  createPage(title: string): PageData;
  loadPage(title: string): Promise<void> | void;
  openPage(page: PageData): void;
  /** Deja el cursor en un bloque de la nota abierta. */
  setCursor(blockId: string): void;
  renderBlocks(): void;
  showToast(message: string): void;
}

export interface OmnibarController {
  /** Rehace el desplegable con el valor actual del buscador. */
  update(): void;
  /** Cierra (y opcionalmente limpia) el desplegable. */
  close(clear?: boolean): void;
}

export function initOmnibar(host: OmnibarHost): OmnibarController {
  const input = document.getElementById("sidebar-search-input") as HTMLInputElement;
  const dropdown = document.getElementById("search-results-dropdown") as HTMLDivElement;
  const hint = document.getElementById("sidebar-search-hint") as HTMLElement;

/* Omnibar Search & Quick Creator Dropdown */
let selectedDropdownIndex = 0;
let searchResultsCloseTimer: number | null = null;
let searchResultsPendingClear = false;
/** Títulos coincidentes: también se pintan por tandas (bóvedas grandes). */
const TITLE_RESULTS_CHUNK = 10;
let titleMatches: PageData[] = [];
let titleMatchesShown = 0;
/** Índice incremental de etiquetas: red de seguridad en web y bóvedas SAF;
 *  en las bóvedas locales de Tauri las sirve Rust desde la caché de metadatos. */
const tagSearchIndex = new TagSearchIndex();

function openSearchResults(): void {
  if (searchResultsCloseTimer !== null) {
    window.clearTimeout(searchResultsCloseTimer);
    searchResultsCloseTimer = null;
  }
  const wasVisible = dropdown.classList.contains("visible");
  const wasClosing = dropdown.classList.contains("is-menu-closing");
  searchResultsPendingClear = false;
  dropdown.classList.remove("is-menu-closing");
  dropdown.classList.add("visible");
  if (!wasVisible || wasClosing) {
    replayAnimation(dropdown, "is-menu-opening");
  }
}

function closeSearchResults(clear = false): void {
  searchResultsPendingClear = searchResultsPendingClear || clear;
  if (!dropdown.classList.contains("visible")) {
    if (searchResultsPendingClear) {
      dropdown.innerHTML = "";
      searchResultsPendingClear = false;
    }
    return;
  }
  if (searchResultsCloseTimer !== null) return;

  dropdown.classList.remove("is-menu-opening");
  dropdown.classList.add("is-menu-closing");

  const finish = () => {
    searchResultsCloseTimer = null;
    dropdown.classList.remove("visible");
    dropdown.classList.remove("is-menu-closing");
    if (searchResultsPendingClear) {
      dropdown.innerHTML = "";
      searchResultsPendingClear = false;
    }
  };
  const delay = motionDuration(MENU_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  searchResultsCloseTimer = window.setTimeout(finish, delay);
}

/** Limpia el buscador y devuelve la pista del panel de búsqueda. */
function clearSidebarSearchInput(): void {
  input.value = "";
  hint.hidden = false;
}

function updateOmnibarDropdown() {
  const query = input.value.trim();
  hint.hidden = query.length > 0;

  if (!query) {
    closeSearchResults(true);
    // Consulta vacía: solo cancela la búsqueda de contenido pendiente.
    scheduleContentSearch("");
    return;
  }

  const pages = host.getPages();
  const lowerQuery = query.toLowerCase();
  const matches = pages.filter((p) => p.title.toLowerCase().includes(lowerQuery));
  const exactMatch = pages.some((p) => p.title.toLowerCase() === lowerQuery);

  dropdown.innerHTML = "";
  openSearchResults();
  selectedDropdownIndex = 0;

  // 1. Option to create note if no exact match
  if (!exactMatch) {
    const createItem = document.createElement("div");
    createItem.className = "search-dropdown-item create-new";
    const createLabel = document.createElement("span");
    createLabel.className = "search-dropdown-create-label";
    createLabel.append(document.createTextNode(`${translate("Crear nota")} `));
    const createTitle = document.createElement("strong");
    createTitle.textContent = `"${query}"`;
    createLabel.appendChild(createTitle);
    createItem.append(omnibarIcon("create"), createLabel);
    createItem.addEventListener("click", () => {
      const newPage = host.createPage(query);
      clearSidebarSearchInput();
      closeSearchResults(true);
      host.showToast(`Nota "${query}" creada`);
      host.loadPage(newPage.title);
    });
    dropdown.appendChild(createItem);
  }

  // 2. Matching existing pages (en tandas, como los resultados de contenido).
  appendTitleMatchChunk(matches);

  highlightDropdownItem(0);
  // Resultados "En el contenido": con debonce para no competir con los
  // resultados por título (que pintan al instante).
  scheduleContentSearch(query);
}

/**
 * Pinta la siguiente tanda de notas cuyo título coincide. Con `reset` se
 * reemplaza la lista completa al cambiar la consulta; si no, solo se añaden
 * nuevas filas. Nunca se crea un nodo por nota de golpe.
 */
function appendTitleMatchChunk(reset: PageData[] | null = null): void {
  if (reset) {
    titleMatches = reset;
    titleMatchesShown = 0;
  }
  if (titleMatches.length === 0) {
    dropdown.querySelector('[data-omnibar-section="titles"]')?.remove();
    return;
  }
  const section = ensureOmnibarSection(dropdown, "titles", translate("Notas"), titleMatches.length);
  section.querySelector(".search-dropdown-more-titles")?.remove();
  const end = Math.min(titleMatchesShown + TITLE_RESULTS_CHUNK, titleMatches.length);

  for (let i = titleMatchesShown; i < end; i++) {
    const m = titleMatches[i];
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-note";
    const pageLabel = pageDisplayTitle(m);
    const result = document.createElement("span");
    result.className = "search-dropdown-page";
    const label = document.createElement("span");
    label.className = "vault-tree-page-label";
    label.title = pageLabel;
    label.textContent = pageLabel;
    result.append(omnibarIcon(m.isJournal ? "journal" : "note"), label);
    item.appendChild(result);
    // Espacio horizontal útil: la carpeta desambigua notas con el mismo título.
    const directory = m.path.split("/").slice(0, -1).join("/");
    if (directory) {
      const meta = document.createElement("span");
      meta.className = "search-dropdown-item-meta";
      meta.title = directory;
      meta.textContent = directory;
      item.appendChild(meta);
    }
    item.addEventListener("click", () => {
      clearSidebarSearchInput();
      closeSearchResults(true);
      host.loadPage(m.title);
    });
    section.appendChild(item);
  }
  titleMatchesShown = end;

  if (titleMatchesShown < titleMatches.length) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "search-dropdown-item search-dropdown-more search-dropdown-more-titles";
    more.textContent = `${translate("Mostrar más notas")} (${titleMatches.length - titleMatchesShown})`;
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      appendTitleMatchChunk();
      input.focus();
      highlightDropdownItem(selectedDropdownIndex);
    });
    section.appendChild(more);
  }
}

/* ==================== BÚSQUEDA DE CONTENIDO (OMNIBAR) ==================== */

/** Índice en memoria del contenido del vault; se reconstruye solo al cambiar la versión. */
const contentSearchIndex = new ContentSearchIndex();
let contentSearchTimer: number | null = null;
/** Identifica la búsqueda en curso: solo la última respuesta del backend pinta. */
let contentSearchRun = 0;
/** Resultados de contenido: se pintan por tandas para no montarlos todos. */
const CONTENT_RESULTS_CHUNK = 10;
let contentHits: ContentHit[] = [];
let contentHitsShown = 0;
let contentHitsQuery = "";

function cancelScheduledContentSearch(): void {
  if (contentSearchTimer !== null) {
    clearTimeout(contentSearchTimer);
    contentSearchTimer = null;
  }
}

/**
 * Lanza la búsqueda de contenido con debonce de 150 ms y un mínimo de 2
 * caracteres. Con la consulta vacía solo cancela lo pendiente.
 */
function scheduleContentSearch(query: string): void {
  cancelScheduledContentSearch();
  if (query.trim().length < 2) return;
  contentSearchTimer = window.setTimeout(() => {
    contentSearchTimer = null;
    void runContentSearch(query);
  }, 150);
}

/**
 * FASE 4-B: en Tauri la búsqueda vive en Rust (`search_content`, índice
 * plegado con mantenimiento O(delta)); el hit trae la página en variante
 * metadata, pero el bloque ganador va COMPLETO, suficiente para pintar el
 * fragmento sin rehidratar nada. Con backend sin caché activa (p. ej. bóveda
 * SAF) o en web, escala al índice del front (criterios idénticos). Las
 * etiquetas siguen la misma regla: `search_tags` en Rust o el índice del front.
 */
async function runContentSearch(query: string): Promise<void> {
  const run = ++contentSearchRun;
  let hits: ContentHit[] | null = null;
  let tags: TagMatch[] | null = null;
  if (isTauri()) {
    const [hitsResult, tagsResult] = await Promise.allSettled([
      invoke<ContentHit[]>("search_content", { query, limit: 25 }),
      invoke<TagMatch[]>("search_tags", { query, limit: TAG_RESULTS_LIMIT }),
    ]);
    if (hitsResult.status === "fulfilled") hits = hitsResult.value;
    else console.debug("search_content no disponible; índice del front:", hitsResult.reason);
    if (tagsResult.status === "fulfilled") tags = tagsResult.value;
  }
  if (!hits) {
    // Antes de cada búsqueda se refresca el índice con las versiones por nota
    // (incremental): si nada cambió desde la última llamada, es gratis.
    contentSearchIndex.update(host.getPages(), host.getVersionView());
    hits = contentSearchIndex.search(query);
  }
  if (!tags) {
    tagSearchIndex.update(host.getPages(), host.getVersionView());
    tags = tagSearchIndex.search(query, TAG_RESULTS_LIMIT);
  }
  // El backend puede responder tarde (siempre async ahora): si mientras
  // tanto se lanzó otra búsqueda, esta respuesta ya está obsoleta.
  if (run !== contentSearchRun) return;
  renderTagMatches(query, tags);
  renderContentResults(query, hits);
}

/**
 * Añade la sección "Etiquetas (N)": una fila por etiqueta con el número de
 * notas que la usan. Al tocarla se escribe `#etiqueta` en el buscador y la
 * búsqueda incremental sigue como siempre (sin filtros ocultos).
 */
function renderTagMatches(query: string, tags: TagMatch[]): void {
  if (tags.length === 0) return;
  if (input.value.trim() !== query) return;
  if (searchResultsCloseTimer !== null) return;
  if (!dropdown.classList.contains("visible")) return;

  const section = ensureOmnibarSection(dropdown, "tags", translate("Etiquetas"), tags.length);
  for (const match of tags) {
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-tag";
    const chip = document.createElement("span");
    chip.className = "search-dropdown-tag-chip";
    chip.textContent = `#${match.tag}`;
    const meta = document.createElement("span");
    meta.className = "search-dropdown-item-meta";
    meta.textContent = `${match.count} ${translate(match.count === 1 ? "nota" : "notas")}`;
    item.append(chip, meta);
    item.addEventListener("click", (event) => {
      // La fila se reemplaza al re-buscar: sin esto el click llegaría al
      // listener global con un nodo ya desmontado y cerraría el desplegable.
      event.stopPropagation();
      input.value = `#${match.tag} `;
      input.focus();
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    section.appendChild(item);
  }
}

/**
 * Añade la sección "En el contenido (N)" al desplegable. Se descarta si la
 * consulta del input ya no es la buscada (el debonce puede quedar obsoleto)
 * o si no hay coincidencias. El título va sin el prefijo diario/journal y los
 * fragmentos se pintan con textContent y mark: nunca con HTML del contenido
 * de una nota.
 */
function renderContentResults(query: string, hits: ContentHit[]): void {
  if (hits.length === 0) return;
  if (input.value.trim() !== query) return;
  if (searchResultsCloseTimer !== null) return;
  if (!dropdown.classList.contains("visible")) return;

  contentHits = hits;
  contentHitsShown = 0;
  contentHitsQuery = query;

  ensureOmnibarSection(dropdown, "content", translate("En el contenido"), hits.length);

  appendContentHitChunk();

  // Reaplica la selección vigente para que flechas y Enter funcionen también
  // sobre los resultados de contenido (y sobre «Mostrar más»).
  highlightDropdownItem(selectedDropdownIndex);
}

/**
 * Añade la siguiente tanda de resultados de contenido al desplegable. Quita el
 * botón anterior y lo vuelve a poner si quedan hits, de modo que nunca se
 * montan más de `CONTENT_RESULTS_CHUNK` nuevos nodos por interacción.
 */
function appendContentHitChunk(): void {
  const section = dropdown.querySelector<HTMLElement>(
    '[data-omnibar-section="content"]'
  );
  if (!section) return;
  section.querySelector(".search-dropdown-more-results")?.remove();

  const end = Math.min(contentHitsShown + CONTENT_RESULTS_CHUNK, contentHits.length);
  for (let i = contentHitsShown; i < end; i++) {
    const hit = contentHits[i];
    const item = document.createElement("div");
    item.className = "search-dropdown-item search-dropdown-content";

    const head = document.createElement("div");
    head.className = "search-dropdown-content-head";
    const title = document.createElement("strong");
    title.textContent = hit.page.title.replace(/^(?:diario|journal)\s+/i, "");
    head.append(omnibarIcon("content"), title);
    if (hit.count > 1) {
      const count = document.createElement("span");
      count.className = "search-dropdown-content-count";
      count.textContent = String(hit.count);
      count.title = `${hit.count} ${translate("coincidencias")}`;
      head.appendChild(count);
    }

    // Se renderiza el bloque COMPLETO y se recorta ya en el DOM: recortar el
    // Markdown antes de renderizar dejaba `**` sin cerrar y negritas cruzadas.
    const excerpt = createRenderedSnippet(
      visibleBlockText(hit.block.content),
      contentHitsQuery
    );

    const expand = document.createElement("button");
    expand.type = "button";
    expand.className = "search-dropdown-expand";
    expand.textContent = translate("Ver bloque completo");
    expand.hidden = true;
    expand.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleFullContentBlock(item, hit, expand);
    });

    item.append(head, excerpt, expand);
    item.addEventListener("click", () => openContentHit(hit, contentHitsQuery));
    section.appendChild(item);
  }
  contentHitsShown = end;

  if (contentHitsShown < contentHits.length) {
    const more = document.createElement("button");
    more.type = "button";
    more.className = "search-dropdown-item search-dropdown-more search-dropdown-more-results";
    more.textContent = `${translate("Mostrar más resultados")} (${contentHits.length - contentHitsShown})`;
    more.addEventListener("click", (event) => {
      event.stopPropagation();
      appendContentHitChunk();
      // El foco vuelve al input: las flechas siguen recorriendo la lista.
      input.focus();
      highlightDropdownItem(selectedDropdownIndex);
    });
    section.appendChild(more);
  }

  // El botón «Ver bloque completo» solo aparece si el fragmento se recortó.
  requestAnimationFrame(refineContentSnippets);
}

/** Muestra u oculta el bloque completo dentro del propio resultado. */
function toggleFullContentBlock(
  item: HTMLElement,
  hit: ContentHit,
  button: HTMLButtonElement
): void {
  const existing = item.querySelector<HTMLElement>(".search-dropdown-full-block");
  if (existing) {
    existing.remove();
    item.classList.remove("is-expanded");
    button.textContent = translate("Ver bloque completo");
    return;
  }
  const full = document.createElement("div");
  full.className = "search-dropdown-full-block";
  full.innerHTML = renderMarkdownToHtml(visibleBlockText(hit.block.content));
  item.appendChild(full);
  item.classList.add("is-expanded");
  button.textContent = translate("Ocultar bloque");
  requestAnimationFrame(refineContentSnippets);
}

/** Ajusta la visibilidad de «Ver bloque completo» tras medir el fragmento. */
function refineContentSnippets(): void {
  dropdown.querySelectorAll<HTMLElement>(".search-dropdown-content").forEach((item) => {
    const snippet = item.querySelector<HTMLElement>(".search-dropdown-snippet");
    const button = item.querySelector<HTMLButtonElement>(".search-dropdown-expand");
    if (!snippet || !button) return;
    button.hidden = !item.classList.contains("is-expanded") && snippet.scrollHeight <= snippet.clientHeight + 1;
  });
}

/**
 * Abre la nota del resultado y deja el cursor en el bloque coincidente. El
 * ajuste de scroll va en un requestAnimationFrame para que el DOM del editor
 * ya esté pintado cuando se busque el `.block-item`.
 */
function openContentHit(hit: ContentHit, query = ""): void {
  clearSidebarSearchInput();
  closeSearchResults(true);
  // FASE 4-B: el hit del backend trae la página en variante metadata y con
  // ruta ABSOLUTA de Rust (`to_page_data_metadata`); `PageData.path` del
  // vault es RELATIVA, así que el match de la copia registrada se hace por
  // id estable (mismo hash de ruta canónica) y por título. Con el boot de
  // metadatos (4-E) la copia del vault llega `blocksLoaded: false` y
  // `openPage` rehidrata vía `ensurePageLoaded` antes del render.
  const storedPage =
    host.getPages().find((page) => page.id === hit.page.id) ??
    host.getPages().find((page) => page.title === hit.page.title);
  host.openPage(storedPage ?? hit.page);
  host.setCursor(hit.block.id);
  requestAnimationFrame(() => {
    // CSS.escape: los ids de bloque pueden contener caracteres del selector.
    let item = document.querySelector<HTMLElement>(
      `.block-item[data-id="${CSS.escape(hit.block.id)}"]`
    );
    if (!item) return;

    // Si el bloque vive dentro de un padre colapsado, el editor no lo pinta.
    if (expandAncestorsToBlock(host.getCurrentPage().blocks, hit.block.id)) {
      host.renderBlocks();
      const refreshed = document.querySelector<HTMLElement>(
        `.block-item[data-id="${CSS.escape(hit.block.id)}"]`
      );
      if (!refreshed) return;
      item = refreshed;
    }

    item.scrollIntoView({ behavior: "smooth", block: "center" });
    item.classList.remove("search-hit-pulse");
    // Reinicia la animación si se pulsea dos veces el mismo bloque.
    void item.offsetWidth;
    item.classList.add("search-hit-pulse");
    item.addEventListener("animationend", () => item.classList.remove("search-hit-pulse"), {
      once: true,
    });

    const editor = item.querySelector<HTMLElement>(".block-editor");
    if (!editor) return;
    const range = locateMatch(
      editor.textContent || "",
      query,
      hit.index,
      hit.matchLength
    );
    if (range) selectEditorRange(editor, range.start, range.end);
  });
}

/**
 * Expande los ancestros colapsados de un bloque. Devuelve true si cambió el
 * estado de algún nodo, para que el llamador vuelva a pintar el árbol.
 */


function highlightDropdownItem(index: number) {

  const items = dropdown.querySelectorAll<HTMLDivElement>(".search-dropdown-item");
  if (items.length === 0) return;

  items.forEach((it, idx) => {
    it.classList.toggle("selected", idx === index);
  });
  selectedDropdownIndex = index;
}

input.addEventListener("input", updateOmnibarDropdown);

input.addEventListener("keydown", (e: KeyboardEvent) => {
  const items = dropdown.querySelectorAll<HTMLDivElement>(".search-dropdown-item");

  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (items.length > 0) {
      const next = (selectedDropdownIndex + 1) % items.length;
      highlightDropdownItem(next);
      items[next].scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (items.length > 0) {
      const prev = (selectedDropdownIndex - 1 + items.length) % items.length;
      highlightDropdownItem(prev);
      items[prev].scrollIntoView({ block: "nearest" });
    }
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (items.length > 0 && selectedDropdownIndex < items.length) {
      items[selectedDropdownIndex].click();
    } else {
      const title = input.value.trim();
      if (title) {
        const newPage = host.createPage(title);
        clearSidebarSearchInput();
        closeSearchResults(true);
        host.loadPage(newPage.title);
      }
    }
  } else if (e.key === "Escape") {
    closeSearchResults();
  }
});

window.addEventListener("click", (e) => {
  if (!input.contains(e.target as Node) && !dropdown.contains(e.target as Node)) {
    closeSearchResults();
  }
});
  return { update: updateOmnibarDropdown, close: closeSearchResults };
}
