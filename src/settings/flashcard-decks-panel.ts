/**
 * Panel «Mazos» de Ajustes → Flashcards (Desktop): mazo activo, mosaico de
 * mazos personalizados, editor de notas del mazo y árbol de selección
 * paginado que comparte con los selectores de borrado.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la bóveda, el gestor de
 * tarjetas, el filtro global y el refresco de la sesión de repaso.
 */
import { translate } from "../i18n";
import { invoke } from "@tauri-apps/api/core";
import type { PageData } from "../types";
import type { FSRSParameters } from "../editor/fsrs";
import type { VaultVersionView } from "../store/vault";
import { DECK_SEPARATOR, normalizeDeckTitle } from "../deck-title";
import {
  FLASHCARD_DECK_NAME_MAX_LENGTH,
  addFlashcardDeck,
  deckFSRSSettings,
  deleteFlashcardDeck,
  emptyFlashcardDeckFile,
  findFlashcardDeck,
  flashcardDeckContainsPageTitle,
  flashcardDeckPageTitlesEqual,
  mergeFlashcardDeckSelection,
  normalizeFlashcardDeckName,
  resolveFlashcardDeckPageTitles,
  updateFlashcardDeck,
  validateFlashcardDeckName,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import { writeFlashcardPageFilter, readFlashcardPageFilter, filterPagesForReview } from "../store/flashcard-page-filter";
import { deckDailyLimits } from "../store/flashcard-limits";
import {
  FlashcardsManager,
  type FlashcardReviewOrder,
  type FlashcardPageStats,
} from "../views/flashcards-manager";
import type { FlashcardLoadProgress, FlashcardLoader } from "../views/flashcard-loader";
import {
  buildDeckTree,
  collectDeckPageTitles,
  compareDeckNodesByName,
  flattenDeckRows,
  getDeckSelectionState,
  searchDeckTree,
  sortDeckTree,
  visibleDeckRoots,
  type DeckNode,
  type DeckTree,
} from "../views/flashcard-decks";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";
import { showToast } from "../ui/toast";
import { renderFSRSDeckSelect, renderFSRSSettings } from "./fsrs-panel";
import { pageInGlobalScope } from "./page-scope-panel";
import { FLASHCARD_PAGES_PER_PAGE } from "../views/flashcard-scope-picker";

export interface FlashcardDecksPanelHost {
  getPageFilter(): string[] | null;
  setPageFilter(filter: string[] | null): void;
  getDefaultSettings(): FSRSParameters;
  getManager(): FlashcardsManager;
  getPages(): PageData[];
  getVersionView(): VaultVersionView;
  getVaultRoot(): string | null;
  getLoader(): FlashcardLoader;
  runScan(options: { order: FlashcardReviewOrder; allowedTitles?: string[]; onDone: () => void }): void;
  isFlashcardsView(): boolean;
  startFlashcardsSession(): void;
  isDesktopReady(): boolean;
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  getPageByTitle(title: string): PageData | undefined;
  invalidateChasquiIndex(): void;
  getReviewOrder(): FlashcardReviewOrder;
  setReviewOrder(order: FlashcardReviewOrder): void;
}

let host: FlashcardDecksPanelHost | null = null;

function getHost(): FlashcardDecksPanelHost {
  if (!host) throw new Error("flashcard-decks-panel: falta configureFlashcardDecksPanel()");
  return host;
}

// Estado y refs del panel (antes en desktop.ts).
let flashcardPageFilter: string[] | null = readFlashcardPageFilter(localStorage);

export function getFlashcardPageFilter(): string[] | null {
  return flashcardPageFilter;
}

export function getFlashcardDeckFile(): FlashcardDeckFile {
  return flashcardDeckFile;
}

export function setFlashcardDeckFile(file: FlashcardDeckFile): void {
  flashcardDeckFile = file;
}

export function getActiveFlashcardDeckId(): string | null {
  return activeFlashcardDeckId;
}

/** Páginas que aportan tarjetas al mazo activo. */
export function flashcardScanPages(pages: PageData[]): PageData[] {
  return filterPagesForReview(pages, flashcardPageFilter);
}

/** Modos de orden del selector de notas a repasar. */
type FlashcardPagesSortMode = "title-asc" | "title-desc" | "created-desc" | "created-asc";
const FLASHCARD_PAGES_SORT_STORAGE_KEY = "sinnotas-flashcard-sort";
const FLASHCARD_PAGES_SORT_MODES: FlashcardPagesSortMode[] = [
  "title-asc",
  "title-desc",
  "created-desc",
  "created-asc",
];

const storedFlashcardPagesSort = localStorage.getItem(FLASHCARD_PAGES_SORT_STORAGE_KEY);
let flashcardPagesSortMode: FlashcardPagesSortMode =
  storedFlashcardPagesSort !== null &&
  (FLASHCARD_PAGES_SORT_MODES as string[]).includes(storedFlashcardPagesSort)
    ? (storedFlashcardPagesSort as FlashcardPagesSortMode)
    : "title-asc";

const flashcardPagesContainer = document.getElementById("flashcard-pages-container") as HTMLDivElement;
const flashcardPagesList = document.getElementById("flashcard-pages-list") as HTMLDivElement;
const btnFlashcardPagesSelectAll = document.getElementById("btn-flashcard-pages-select-all") as HTMLButtonElement;
const btnFlashcardPagesSelectNone = document.getElementById("btn-flashcard-pages-select-none") as HTMLButtonElement;
const btnFlashcardPagesSave = document.getElementById("btn-flashcard-pages-save") as HTMLButtonElement;
const flashcardPagesStatus = document.getElementById("flashcard-pages-status") as HTMLSpanElement;
const flashcardPagesSearch = document.getElementById("flashcard-pages-search") as HTMLInputElement | null;
const flashcardPagesSort = document.getElementById("flashcard-pages-sort") as HTMLSelectElement | null;
const flashcardActiveDeckSelect = document.getElementById("flashcard-active-deck") as HTMLSelectElement | null;
const flashcardDeckSwitcher = document.getElementById("flashcard-deck-switcher") as HTMLSelectElement | null;
const flashcardDecksGrid = document.getElementById("flashcard-decks-grid") as HTMLDivElement | null;
const btnFlashcardDeckNew = document.getElementById("btn-flashcard-deck-new") as HTMLButtonElement | null;
const btnFlashcardDeckEditActive = document.getElementById("btn-flashcard-deck-edit-active") as HTMLButtonElement | null;
const btnFlashcardDeckDeleteActive = document.getElementById("btn-flashcard-deck-delete-active") as HTMLButtonElement | null;
const btnFlashcardDeckCancel = document.getElementById("btn-flashcard-deck-cancel") as HTMLButtonElement | null;
const flashcardDeckEditor = document.getElementById("flashcard-deck-editor") as HTMLDivElement | null;
const flashcardDeckEditorTitle = document.getElementById("flashcard-deck-editor-title") as HTMLHeadingElement | null;
const flashcardDeckEditorHelp = document.getElementById("flashcard-deck-editor-help") as HTMLParagraphElement | null;
const flashcardDeckEditorEmpty = document.getElementById("flashcard-deck-editor-empty") as HTMLParagraphElement | null;
const flashcardDeckNameInput = document.getElementById("flashcard-deck-name") as HTMLInputElement | null;
const flashcardDeckActivateOnSave = document.getElementById("flashcard-deck-activate-on-save") as HTMLInputElement | null;

/** Texto (sans acentos) con el que se filtran los mazos en el selector. */
let flashcardPagesSearchText = "";

/** Página actual del paginado del selector. Se vuelve a 1 al cambiar de
 * búsqueda u orden clave. Cada página contiene mazos raíz completos. */
let flashcardPagesCurrentPage = 1;
/** Total de páginas de la lista visible (con búsqueda aplicada). */
let flashcardPagesTotalPages = 1;

/** Mazos contraídos por el usuario. El estado vive mientras dure la app para
 * que marcar una casilla no vuelva a desplegar todo el árbol. */
const flashcardDeckCollapsed = new Set<string>();

/** Borrador de casillas mientras el usuario navega entre páginas del
 * paginado. Sin este mapa, re-renderizar una página perdería los cambios
 * hechos en otras; persiste hasta guardar el mazo. */
const flashcardPagesDraftSelection = new Map<string, boolean>();

/* ==================== MAZOS PERSONALIZADOS ==================== */

const flashcardDeckRepository = new FlashcardDeckRepository();
let flashcardDeckFile: FlashcardDeckFile = emptyFlashcardDeckFile();
let activeFlashcardDeckId: string | null = null;
let flashcardDecksLoadToken = 0;
/** Editor del mazo abierto. Para un mazo nuevo, `editorId` es null y
 * `editorIsNew` indica que todavía no existe en el archivo. */
let flashcardDeckEditorOpen = false;
let flashcardDeckEditorId: string | null = null;
let flashcardDeckEditorIsNew = false;
/** Notas del mazo antes de editar. Define el estado inicial de las casillas. */
let flashcardDeckEditorBaseTitles: string[] = [];
/** Conserva los cambios del nombre mientras se repinta el árbol. */
let flashcardDeckEditorName = "";
/** ¿El usuario ya tocó el nombre del mazo abierto? Evita mostrar el error de
 * campo vacío nada más abrir el editor de un mazo nuevo. */
let flashcardDeckEditorNameTouched = false;

/** Estado predeterminado (sin tocar) de una nota según el mazo en edición. */
function flashcardPageDefaultState(title: string): boolean {
  const base = flashcardDeckEditorOpen
    ? flashcardDeckEditorBaseTitles
    : flashcardPageFilter;
  if (base === null) return !flashcardDeckEditorOpen;
  const normalized = normalizeDeckTitle(title).toLowerCase();
  return base.some(
    (stored) => normalizeDeckTitle(stored).toLowerCase() === normalized
  );
}
/** Al renombrar una nota, traslada su selección y su filtro al título nuevo. */
export function renameFlashcardPageReferences(oldTitle: string, newTitle: string): void {
  if (flashcardPageFilter !== null) {
    const oldNormalized = normalizeDeckTitle(oldTitle).toLowerCase();
    let changed = false;
    const nextFilter = flashcardPageFilter.map((title) => {
      if (normalizeDeckTitle(title).toLowerCase() !== oldNormalized) return title;
      changed = true;
      return newTitle;
    });
    if (changed) {
      flashcardPageFilter = [...new Set(nextFilter)];
      writeFlashcardPageFilter(localStorage, flashcardPageFilter);
      getHost().getManager().setPageFilter(flashcardPageFilter);
    }
  }

  if (flashcardPagesDraftSelection.has(oldTitle)) {
    const selected = flashcardPagesDraftSelection.get(oldTitle) as boolean;
    flashcardPagesDraftSelection.delete(oldTitle);
    flashcardPagesDraftSelection.set(newTitle, selected);
  }

  // Los mazos guardan títulos exactos: si la nota estaba en uno, migrarla.
  const oldKey = normalizeDeckTitle(oldTitle).toLowerCase();
  let decksChanged = false;
  const decks = flashcardDeckFile.decks.map((deck) => {
    const nextTitles = deck.pageTitles.map((title) =>
      normalizeDeckTitle(title).toLowerCase() === oldKey ? newTitle : title
    );
    if (nextTitles.every((title, index) => title === deck.pageTitles[index])) {
      return deck;
    }
    decksChanged = true;
    return { ...deck, pageTitles: [...new Set(nextTitles)], updatedAt: Date.now() };
  });
  if (decksChanged) {
    flashcardDeckFile = { ...flashcardDeckFile, decks };
    if (
      flashcardDeckEditorOpen &&
      flashcardDeckEditorId &&
      decks.some((deck) => deck.id === flashcardDeckEditorId)
    ) {
      const editing = findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
      flashcardDeckEditorBaseTitles = editing?.pageTitles ?? [];
    }
    void persistFlashcardDeckFile();
  }
}
/** Fecha de creación consultada al backend (y pendientes), indexadas por
 * `<raíz del vault>\u0000<ruta de la nota>` para invalidarse entre vaults. */
const flashcardPagesCreatedTimes = new Map<string, number | null>();
let flashcardPagesCreatedTimesInFlight = false;
export function flashcardPageCreatedMs(page: PageData | undefined): number | null {
  if (page?.journalDate) {
    const parsed = Date.parse(`${page.journalDate}T00:00:00Z`);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (!page) return null;
  // El snapshot de Rust ya trae la creación: evita una invocación extra.
  if (typeof page.createdAtMs === "number" && Number.isFinite(page.createdAtMs)) {
    return page.createdAtMs;
  }
  const root = getHost().getVaultRoot() ?? "";
  const cached = flashcardPagesCreatedTimes.get(`${root}\u0000${page.path}`);
  return cached === null || cached === undefined ? null : cached;
}

/** Pide al backend las fechas de creación faltantes (una sola invocación por
 * lote) y devuelve true si al terminar quedaron datos nuevos para ordenar. */
export async function fillFlashcardPagesCreatedTimes(titles: string[]): Promise<boolean> {
  if (flashcardPagesCreatedTimesInFlight) return false;
  const root = getHost().getVaultRoot() ?? "";
  const missing = [
    ...new Set(
      titles
        .map((title) => getHost().getPageByTitle(title))
        .filter((page): page is PageData => Boolean(page))
        .filter((page) => !page.journalDate)
        .filter((page) => !flashcardPagesCreatedTimes.has(`${root}\u0000${page.path}`))
        .map((page) => page.path),
    ),
  ];
  if (missing.length === 0) return false;

  flashcardPagesCreatedTimesInFlight = true;
  try {
    const response = await invoke<
      Array<{ path: string; createdAt: number | null }>
    >("read_note_created_times", { paths: missing });
    response.forEach((entry) => {
      flashcardPagesCreatedTimes.set(`${root}\u0000${entry.path}`, entry.createdAt);
    });
    // Lotes cuyo backend falló devuelven null: guardados para no reintentar en bucle.
    missing.forEach((path) => {
      if (!flashcardPagesCreatedTimes.has(`${root}\u0000${path}`)) {
        flashcardPagesCreatedTimes.set(`${root}\u0000${path}`, null);
      }
    });
    return true;
  } catch {
    // Sin fechas del backend la ordenación por creación deja las desconocidas al final.
    missing.forEach((path) => {
      flashcardPagesCreatedTimes.set(`${root}\u0000${path}`, null);
    });
    return false;
  } finally {
    flashcardPagesCreatedTimesInFlight = false;
  }
}
function buildFlashcardDeckCreatedCache(tree: DeckTree): Map<string, number | null> {
  const cache = new Map<string, number | null>();

  const visit = (node: DeckNode): number | null => {
    let earliest: number | null = null;
    for (const title of node.pageTitles) {
      const createdAt = flashcardPageCreatedMs(getHost().getPageByTitle(title));
      if (createdAt !== null && (earliest === null || createdAt < earliest)) {
        earliest = createdAt;
      }
    }
    for (const child of node.children) {
      const childCreatedAt = visit(child);
      if (childCreatedAt !== null && (earliest === null || childCreatedAt < earliest)) {
        earliest = childCreatedAt;
      }
    }
    cache.set(node.id, earliest);
    return earliest;
  };

  tree.roots.forEach(visit);
  return cache;
}

/** Comparador del árbol según el orden elegido en Ajustes. */
function createFlashcardDeckComparator(
  tree: DeckTree
): (left: DeckNode, right: DeckNode) => number {
  if (flashcardPagesSortMode === "title-asc") return compareDeckNodesByName;
  if (flashcardPagesSortMode === "title-desc") {
    return (left, right) => -compareDeckNodesByName(left, right);
  }

  const createdCache = buildFlashcardDeckCreatedCache(tree);
  return (left, right) => {
    const leftCreated = createdCache.get(left.id) ?? null;
    const rightCreated = createdCache.get(right.id) ?? null;
    if (leftCreated === null && rightCreated === null) {
      return compareDeckNodesByName(left, right);
    }
    if (leftCreated === null) return 1;
    if (rightCreated === null) return -1;
    const difference =
      flashcardPagesSortMode === "created-desc"
        ? rightCreated - leftCreated
        : leftCreated - rightCreated;
    return difference || compareDeckNodesByName(left, right);
  };
}

/** Estado efectivo de una nota: borrador del usuario > filtro guardado. */
function flashcardPageSelected(title: string): boolean {
  return flashcardPagesDraftSelection.has(title)
    ? (flashcardPagesDraftSelection.get(title) as boolean)
    : flashcardPageDefaultState(title);
}

/** Vuelve a pintar el árbol conservando la posición del scroll. */
function renderFlashcardDecksPreservingScroll(): void {
  const scrollTop = flashcardPagesList.scrollTop;
  renderFlashcardPagesFilter(false);
  flashcardPagesList.scrollTop = scrollTop;
}

/** Marca o desmarca un mazo completo, incluidos todos sus descendientes. */
function setFlashcardDeckSelection(node: DeckNode, selected: boolean): void {
  for (const title of collectDeckPageTitles(node)) {
    flashcardPagesDraftSelection.set(title, selected);
  }
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
}

/** Añade una fila del árbol con su indentación y su casilla tri-estado. */
function appendFlashcardDeckRow(
  node: DeckNode,
  depth: number,
  matchedBySearch: boolean
): void {
  const row = document.createElement("div");
  row.className = "flashcard-deck-row";
  row.classList.toggle("is-search-match", matchedBySearch);
  row.style.setProperty("--deck-depth", String(depth));
  row.setAttribute("role", "treeitem");
  row.setAttribute("aria-level", String(depth + 1));
  row.title = node.path.join(DECK_SEPARATOR);

  if (node.children.length > 0) {
    const collapsed = flashcardDeckCollapsed.has(node.id);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "flashcard-deck-toggle";
    toggle.setAttribute("aria-label", collapsed ? "Expandir mazo" : "Contraer mazo");
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.textContent = collapsed ? "▸" : "▾";
    toggle.addEventListener("click", () => {
      if (flashcardDeckCollapsed.has(node.id)) flashcardDeckCollapsed.delete(node.id);
      else flashcardDeckCollapsed.add(node.id);
      renderFlashcardDecksPreservingScroll();
    });
    row.appendChild(toggle);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "flashcard-deck-toggle is-placeholder";
    spacer.setAttribute("aria-hidden", "true");
    row.appendChild(spacer);
  }

  const label = document.createElement("label");
  label.className = "flashcard-deck-label";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  const state = getDeckSelectionState(node, flashcardPageSelected);
  checkbox.checked = state === "checked";
  checkbox.indeterminate = state === "indeterminate";
  checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
  checkbox.addEventListener("change", () => {
    setFlashcardDeckSelection(node, checkbox.checked);
  });
  label.appendChild(checkbox);

  const name = document.createElement("span");
  name.className = "flashcard-deck-name";
  name.textContent = node.name;
  label.appendChild(name);
  row.appendChild(label);

  const count = document.createElement("span");
  count.className = "flashcard-deck-count";
  const cardLabel = translate(node.totalCardCount === 1 ? "tarjeta" : "tarjetas");
  const noteLabel = translate(node.totalPageCount === 1 ? "nota" : "notas");
  count.textContent =
    node.totalPageCount > 1
      ? `${node.totalCardCount} ${cardLabel} · ${node.totalPageCount} ${noteLabel}`
      : `${node.totalCardCount} ${cardLabel}`;
  row.appendChild(count);

  flashcardPagesList.appendChild(row);
}

/* ==================== MAZOS PERSONALIZADOS: UI Y ESTADO ==================== */

function flashcardVaultRoot(): string | null {
  return getHost().getVaultRoot();
}

export function activeFlashcardDeck(): FlashcardDeck | null {
  return findFlashcardDeck(flashcardDeckFile, activeFlashcardDeckId);
}

function flashcardDeckPages(deck: FlashcardDeck): string[] {
  // No recortar contra `getPagesWithCards()`: con un escaneo parcial eso
  // encogía el filtro en cada arranque y dejaba fuera notas del mazo.
  return resolveFlashcardDeckPageTitles(deck);
}

function flashcardDeckStats(
  deck: FlashcardDeck,
  statsByPage: ReadonlyMap<string, FlashcardPageStats>
): FlashcardPageStats {
  return FlashcardsManager.sumCardStats(flashcardDeckPages(deck), statsByPage);
}

function allFlashcardStats(
  statsByPage: ReadonlyMap<string, FlashcardPageStats>
): FlashcardPageStats {
  return FlashcardsManager.sumAllCardStats(statsByPage);
}

function deckStatsLabel(stats: FlashcardPageStats): string {
  if (stats.total === 0) return "Sin tarjetas";
  const cards = translate(stats.total === 1 ? "tarjeta" : "tarjetas");
  const pending = translate(stats.due === 1 ? "pendiente" : "pendientes");
  return `${stats.total} ${cards} · ${stats.due} ${pending}`;
}

function applyActiveFlashcardDeckFilter(options: {
  restartSession: boolean;
  renderTree: boolean;
}): void {
  getHost().invalidateChasquiIndex();
  const deck = activeFlashcardDeck();
  // `flashcardDeckPages` resuelve alias antiguos (`::`) y descarta notas que ya
  // no existen. Si el manager aún no ha escaneado, cae a los títulos guardados.
  flashcardPageFilter = deck ? flashcardDeckPages(deck) : null;
  try {
    writeFlashcardPageFilter(localStorage, flashcardPageFilter);
  } catch {
    // El filtro sigue activo aunque el WebView no permita persistirlo.
  }
  getHost().getManager().setPageFilter(flashcardPageFilter);
  // El motor del repaso usa los ajustes del mazo activo; sin mazo → ajustes
  // globales legados conservados en `getHost().getDefaultSettings()`.
  getHost().getManager().setFSRSParameters(
    activeFlashcardDeck()
      ? deckFSRSSettings(activeFlashcardDeck())
      : getHost().getDefaultSettings()
  );
  // Límites diarios del mazo activo (o los globales con «Todos»).
  getHost().getManager().setDailyLimits(deckDailyLimits(activeFlashcardDeck()));
  renderFSRSSettings();
  if (options.renderTree) renderFlashcardPagesFilter(false);
  if (options.restartSession && getHost().isFlashcardsView()) {
    getHost().startFlashcardsSession();
  }
}

/** Ajustes FSRS de la nota: los del mazo que la contiene (si existe). */
export function pageDeckFSRSSettings(page: PageData): FSRSParameters | undefined {
  for (const deck of flashcardDeckFile.decks) {
    if (flashcardDeckContainsPageTitle(deck, page.title)) return deckFSRSSettings(deck);
  }
  return undefined;
}

/** Guarda el archivo de mazos en serie para no pisar escrituras rápidas. */
let flashcardDeckSaveQueue: Promise<boolean> = Promise.resolve(true);

/**
 * Acción de mazos lanzada desde la UI: si falla, se informa y se mantiene el
 * diálogo abierto. Sin esto el rechazo llega al manejador global, que cierra
 * todos los modales (el «se cierra Ajustes» que reportaba el usuario).
 */
function runDeckAction(action: () => Promise<void>): void {
  void action().catch((error: unknown) => {
    console.error("Falló una acción de mazos:", error);
    showToast(
      error instanceof Error ? error.message : "No se pudo completar la acción de mazos."
    );
  });
}

export function persistFlashcardDeckFile(): Promise<boolean> {
  const task = flashcardDeckSaveQueue.then(async () => {
    try {
      flashcardDeckFile = await flashcardDeckRepository.save(
        flashcardVaultRoot(),
        flashcardDeckFile
      );
      return true;
    } catch (error) {
      console.error("No se pudieron guardar los mazos:", error);
      showToast(
        error instanceof Error
          ? error.message
          : "No se pudieron guardar los mazos."
      );
      return false;
    }
  });
  flashcardDeckSaveQueue = task;
  return task;
}

function createFlashcardDeckTile(options: {
  id: string | null;
  name: string;
  stats: FlashcardPageStats;
  active: boolean;
  editable: boolean;
}): HTMLElement {
  const tile = document.createElement("article");
  tile.className = "flashcard-deck-tile";
  tile.classList.toggle("is-active", options.active);
  tile.setAttribute("role", "listitem");

  const main = document.createElement("button");
  main.type = "button";
  main.className = "flashcard-deck-tile-main";
  main.setAttribute(
    "aria-label",
    options.active
      ? `${options.name}, mazo activo`
      : `Activar el mazo ${options.name}`
  );
  main.addEventListener("click", () => {
    runDeckAction(() => activateFlashcardDeck(options.id));
  });

  const name = document.createElement("span");
  name.className = "flashcard-deck-tile-name";
  const nameText = document.createElement("span");
  nameText.textContent = options.name;
  name.appendChild(nameText);
  if (options.active) {
    const badge = document.createElement("span");
    badge.className = "flashcard-deck-tile-badge";
    badge.textContent = "ACTIVO";
    name.appendChild(badge);
  }
  main.appendChild(name);

  const stats = document.createElement("span");
  stats.className = "flashcard-deck-tile-stats";
  stats.textContent = deckStatsLabel(options.stats);
  main.appendChild(stats);
  tile.appendChild(main);

  const deckId = options.id;
  if (options.editable && deckId) {
    const actions = document.createElement("div");
    actions.className = "flashcard-deck-tile-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "flashcard-deck-tile-action";
    edit.textContent = "Editar";
    edit.addEventListener("click", () => {
      runDeckAction(() => openFlashcardDeckEditorChecked(deckId, false));
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "flashcard-deck-tile-action is-danger";
    remove.textContent = "Eliminar";
    remove.addEventListener("click", () => {
      runDeckAction(() => removeFlashcardDeck(deckId));
    });
    actions.append(edit, remove);
    tile.appendChild(actions);
  }

  return tile;
}

function renderFlashcardDecksUI(): void {
  const statsByPage = getHost().getManager().getCardStatsByPage();
  const decks = [...flashcardDeckFile.decks].sort((left, right) =>
    left.name.localeCompare(right.name, "es", { sensitivity: "base" })
  );

  const fillSelect = (select: HTMLSelectElement | null): void => {
    if (!select) return;
    select.replaceChildren();
    const all = document.createElement("option");
    all.value = "";
    all.textContent = "Todos";
    select.appendChild(all);
    for (const deck of decks) {
      const option = document.createElement("option");
      option.value = deck.id;
      option.textContent = deck.name;
      select.appendChild(option);
    }
    select.value = activeFlashcardDeckId ?? "";
  };
  fillSelect(flashcardActiveDeckSelect);
  fillSelect(flashcardDeckSwitcher);
  syncCustomSelect(flashcardActiveDeckSelect);
  syncCustomSelect(flashcardDeckSwitcher);
  renderFSRSDeckSelect();

  if (flashcardDecksGrid) {
    flashcardDecksGrid.replaceChildren();
    flashcardDecksGrid.appendChild(
      createFlashcardDeckTile({
        id: null,
        name: "Todos",
        stats: allFlashcardStats(statsByPage),
        active: activeFlashcardDeckId === null,
        editable: false,
      })
    );
    for (const deck of decks) {
      flashcardDecksGrid.appendChild(
        createFlashcardDeckTile({
          id: deck.id,
          name: deck.name,
          stats: flashcardDeckStats(deck, statsByPage),
          active: activeFlashcardDeckId === deck.id,
          editable: true,
        })
      );
    }
    const newTile = document.createElement("button");
    newTile.type = "button";
    newTile.className = "flashcard-deck-tile-new";
    const newPlus = document.createElement("span");
    newPlus.className = "flashcard-deck-tile-plus";
    newPlus.textContent = "+";
    newPlus.setAttribute("aria-hidden", "true");
    const newLabel = document.createElement("span");
    newLabel.textContent = translate("Nuevo mazo");
    newTile.append(newPlus, newLabel);
    newTile.setAttribute("aria-label", translate("Nuevo mazo"));
    newTile.addEventListener("click", openNewFlashcardDeckEditor);
    flashcardDecksGrid.appendChild(newTile);
  }

  const activeDeck = activeFlashcardDeck();
  if (btnFlashcardDeckEditActive) {
    btnFlashcardDeckEditActive.disabled = !activeDeck;
  }
  if (btnFlashcardDeckDeleteActive) {
    btnFlashcardDeckDeleteActive.disabled = !activeDeck;
  }

  if (flashcardDeckEditor) {
    flashcardDeckEditor.hidden = !flashcardDeckEditorOpen;
  }
  if (flashcardDeckEditorEmpty) {
    flashcardDeckEditorEmpty.hidden = flashcardDeckEditorOpen;
  }
  if (flashcardDeckEditorOpen && flashcardDeckEditorTitle) {
    const editing = flashcardDeckEditorIsNew
      ? null
      : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
    flashcardDeckEditorTitle.textContent = flashcardDeckEditorIsNew
      ? "Nuevo mazo"
      : `Notas del mazo: ${editing?.name ?? "mazo"}`;
  }
  if (flashcardDeckEditorHelp) {
    flashcardDeckEditorHelp.hidden = !flashcardDeckEditorOpen;
  }
  if (flashcardDeckNameInput && flashcardDeckEditorOpen) {
    flashcardDeckNameInput.value = flashcardDeckEditorName;
    flashcardDeckNameInput.maxLength = FLASHCARD_DECK_NAME_MAX_LENGTH;
  }
  if (flashcardDeckActivateOnSave && flashcardDeckEditorOpen) {
    const editingId = flashcardDeckEditorId;
    flashcardDeckActivateOnSave.checked =
      flashcardDeckEditorIsNew || (editingId !== null && editingId === activeFlashcardDeckId);
  }
  if (btnFlashcardDeckCancel) {
    btnFlashcardDeckCancel.hidden = !flashcardDeckEditorOpen ||
      (!flashcardDeckEditorIsNew && flashcardDeckEditorId === activeFlashcardDeckId);
  }
  updateFlashcardPagesDirtyState();
}

function openFlashcardDeckEditor(
  deckId: string,
  isNew: boolean,
  render = true
): void {
  const deck = findFlashcardDeck(flashcardDeckFile, deckId);
  if (!deck && !isNew) return;
  flashcardDeckEditorOpen = true;
  flashcardDeckEditorId = deck?.id ?? null;
  flashcardDeckEditorIsNew = isNew;
  flashcardDeckEditorBaseTitles = deck ? [...deck.pageTitles] : [];
  flashcardDeckEditorName = deck?.name ?? "";
  flashcardDeckEditorNameTouched = deck ? true : false;
  flashcardPagesDraftSelection.clear();
  for (const title of getHost().getManager().getPagesWithCards()) {
    // Un mazo nuevo parte de todas las notas: es más rápido desmarcar las que
    // sobran que marcar una a una en bóvedas grandes.
    flashcardPagesDraftSelection.set(
      title,
      isNew ? true : flashcardPageDefaultState(title)
    );
  }
  flashcardPagesCurrentPage = 1;
  if (render) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
    flashcardDeckEditor?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
}

async function openFlashcardDeckEditorChecked(
  deckId: string,
  isNew: boolean
): Promise<void> {
  if (!(await confirmDiscardFlashcardDeckDraft(deckId, isNew))) return;
  // Volver a abrir el mazo que ya está en el editor no debe borrar el borrador
  // (por ejemplo, al pulsar otra vez "Editar notas").
  if (!isNew && flashcardDeckEditorOpen && flashcardDeckEditorId === deckId) {
    flashcardDeckEditor?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    return;
  }
  openFlashcardDeckEditor(deckId, isNew);
}

function openNewFlashcardDeckEditor(): void {
  runDeckAction(() => openFlashcardDeckEditorChecked("", true));
}

function closeFlashcardDeckEditor(render = true): void {
  flashcardDeckEditorOpen = false;
  flashcardDeckEditorId = null;
  flashcardDeckEditorIsNew = false;
  flashcardDeckEditorBaseTitles = [];
  flashcardDeckEditorName = "";
  flashcardDeckEditorNameTouched = false;
  flashcardPagesDraftSelection.clear();
  if (render) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
  }
}

/** ¿El editor abierto tiene un nombre o una selección distintos a los guardados? */
function flashcardDeckEditorHasUnsavedChanges(): boolean {
  if (!flashcardDeckEditorOpen) return false;
  if (flashcardDeckEditorIsNew) return true;
  const editing = findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  if (!editing) return true;
  const name = normalizeFlashcardDeckName(
    flashcardDeckNameInput?.value ?? flashcardDeckEditorName
  );
  if (name !== editing.name) return true;
  // Sin notas escaneadas la selección del borrador estaría vacía por defecto:
  // no la interpretes como un cambio real.
  if (
    getHost().getManager().getPagesWithCards().length === 0 &&
    editing.pageTitles.length > 0
  ) {
    return false;
  }
  return !flashcardDeckPageTitlesEqual(
    currentFlashcardDeckEditorTitles(),
    savedFlashcardDeckEditorTitles(editing)
  );
}

async function confirmDiscardFlashcardDeckDraft(
  targetId: string | null,
  targetIsNew: boolean
): Promise<boolean> {
  if (!flashcardDeckEditorHasUnsavedChanges()) return true;
  if (!targetIsNew && flashcardDeckEditorId === targetId) return true;
  return getHost().confirmAction(
    "Hay cambios sin guardar en el mazo. ¿Quieres descartarlos?",
    "Descartar"
  );
}

export async function refreshFlashcardDecksFromVault(force = false): Promise<void> {
  if (!getHost().isDesktopReady() && !force) return;
  // No repintar el editor mientras el usuario tiene cambios sin guardar: el
  // refresco podría llegar al volver a Ajustes y borraría el borrador.
  if (!force && flashcardDeckEditorHasUnsavedChanges()) return;
  const token = ++flashcardDecksLoadToken;
  const previousActiveId = activeFlashcardDeckId;
  const previousFile = JSON.stringify(flashcardDeckFile);
  try {
    const loaded = await flashcardDeckRepository.loadWithMigration(
      flashcardVaultRoot(),
      flashcardPageFilter
    );
    if (token !== flashcardDecksLoadToken) return;
    const decksChanged =
      loaded.activeDeckId !== previousActiveId ||
      JSON.stringify(loaded.file) !== previousFile;
    flashcardDeckFile = loaded.file;
    activeFlashcardDeckId = loaded.activeDeckId;
    applyActiveFlashcardDeckFilter({
      restartSession: decksChanged,
      renderTree: false,
    });
    if (activeFlashcardDeckId) {
      openFlashcardDeckEditor(activeFlashcardDeckId, false, false);
    } else {
      closeFlashcardDeckEditor(false);
    }
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
  } catch (error) {
    console.error("No se pudieron cargar los mazos:", error);
    showToast(
      error instanceof Error
        ? error.message
        : "No se pudieron cargar los mazos."
    );
  }
}

async function activateFlashcardDeck(deckId: string | null): Promise<void> {
  if (deckId !== null && !findFlashcardDeck(flashcardDeckFile, deckId)) return;
  if (!(await confirmDiscardFlashcardDeckDraft(deckId, false))) {
    renderFlashcardDecksUI();
    renderFlashcardPagesFilter(false);
    return;
  }
  activeFlashcardDeckId = deckId;
  flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), deckId);
  applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  if (deckId) {
    // Si ya estamos editando ese mismo mazo, conservar el borrador (podría
    // tener cambios sin guardar) en vez de reiniciarlo desde el archivo.
    if (!(flashcardDeckEditorOpen && flashcardDeckEditorId === deckId)) {
      openFlashcardDeckEditor(deckId, false, false);
    }
  } else {
    closeFlashcardDeckEditor(false);
  }
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  const deck = activeFlashcardDeck();
  showToast(deck ? `Repasando «${deck.name}»` : "Repasando todas las notas");
}

async function removeFlashcardDeck(deckId: string): Promise<void> {
  const deck = findFlashcardDeck(flashcardDeckFile, deckId);
  if (!deck) return;
  const confirmed = await getHost().confirmAction(
    `¿Eliminar el mazo «${deck.name}»? Las notas no se borrarán.`,
    "Eliminar"
  );
  if (!confirmed) return;

  flashcardDeckFile = deleteFlashcardDeck(flashcardDeckFile, deckId);
  if (activeFlashcardDeckId === deckId) {
    activeFlashcardDeckId = null;
    flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), null);
  }
  if (flashcardDeckEditorId === deckId) {
    closeFlashcardDeckEditor(false);
  }
  applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  if (activeFlashcardDeckId) {
    openFlashcardDeckEditor(activeFlashcardDeckId, false, false);
  }
  await persistFlashcardDeckFile();
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  showToast(`Mazo «${deck.name}» eliminado`);
}

async function saveFlashcardDeckEditor(): Promise<void> {
  if (!flashcardDeckEditorOpen || !flashcardDeckNameInput) return;
  const name = normalizeFlashcardDeckName(flashcardDeckNameInput.value);
  const error = validateFlashcardDeckName(
    name,
    flashcardDeckFile.decks,
    flashcardDeckEditorIsNew ? undefined : flashcardDeckEditorId ?? undefined
  );
  if (error) {
    if (flashcardPagesStatus) flashcardPagesStatus.textContent = error;
    return;
  }

  const selected = currentFlashcardDeckEditorTitles();
  const activate = flashcardDeckActivateOnSave?.checked ?? false;
  let targetDeck: FlashcardDeck;
  if (flashcardDeckEditorIsNew) {
    const added = addFlashcardDeck(flashcardDeckFile, name, selected);
    flashcardDeckFile = added.file;
    targetDeck = added.deck;
  } else if (flashcardDeckEditorId) {
    flashcardDeckFile = updateFlashcardDeck(
      flashcardDeckFile,
      flashcardDeckEditorId,
      { name, pageTitles: selected }
    );
    targetDeck =
      findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId) ??
      flashcardDeckFile.decks[flashcardDeckFile.decks.length - 1];
  } else {
    return;
  }

  if (activate) {
    activeFlashcardDeckId = targetDeck.id;
    flashcardDeckRepository.setActiveDeckId(flashcardVaultRoot(), targetDeck.id);
  }
  const shouldApply =
    activate || activeFlashcardDeckId === targetDeck.id;
  if (shouldApply) {
    applyActiveFlashcardDeckFilter({ restartSession: true, renderTree: false });
  }

  flashcardDeckEditorOpen = true;
  flashcardDeckEditorId = targetDeck.id;
  flashcardDeckEditorIsNew = false;
  flashcardDeckEditorBaseTitles = [...targetDeck.pageTitles];
  flashcardDeckEditorName = targetDeck.name;
  const saved = await persistFlashcardDeckFile();
  renderFlashcardDecksUI();
  renderFlashcardPagesFilter(false);
  if (saved) showToast(`Mazo «${targetDeck.name}» guardado`);
}

/** Renderiza el árbol de mazos formado por los títulos de las notas.
 * Cada nota es un mazo; `→` en el título separa mazos y submazos. La
 * selección se guarda como títulos exactos de notas, así que el árbol es solo
 * una capa de presentación sobre el mismo filtro de siempre. */
function showFlashcardPagesLoading(message = "Escaneando notas…"): void {
  if (!flashcardPagesList || !flashcardPagesContainer) return;
  flashcardPagesContainer.hidden = false;
  flashcardPagesList.replaceChildren();
  flashcardPagesTotalPages = 1;
  const loading = document.createElement("div");
  loading.className = "settings-help";
  loading.id = "flashcard-pages-loading";
  loading.style.margin = "0";
  loading.innerText = message;
  flashcardPagesList.appendChild(loading);
  if (btnFlashcardPagesSave) btnFlashcardPagesSave.disabled = true;
  if (flashcardPagesStatus) flashcardPagesStatus.textContent = "";
  const paginationEl = document.getElementById("flashcard-pages-pagination");
  if (paginationEl) paginationEl.hidden = true;
}

export function updateFlashcardPagesProgress(progress: FlashcardLoadProgress): void {
  const loading = document.getElementById("flashcard-pages-loading");
  if (!loading) return;
  const total = Math.max(1, progress.totalPages);
  const percent = Math.min(100, Math.round((progress.scannedPages / total) * 100));
  loading.innerText = `Escaneando notas… ${percent}% (${progress.cards} ${
    progress.cards === 1 ? "tarjeta" : "tarjetas"
  })`;
}

export function renderFlashcardPagesFilter(scanVault = true): void {
  if (!flashcardPagesList || !flashcardPagesContainer) return;

  if (!getHost().isDesktopReady()) {
    showFlashcardPagesLoading("Preparando las notas…");
    return;
  }

  // Sin un mazo en edición no hay árbol que pintar: la sección muestra una
  // ayuda para elegir o crear un mazo.
  if (!flashcardDeckEditorOpen) {
    if (flashcardPagesContainer) flashcardPagesContainer.hidden = true;
    if (flashcardDeckEditor) flashcardDeckEditor.hidden = true;
    if (flashcardDeckEditorEmpty) flashcardDeckEditorEmpty.hidden = false;
    return;
  }

  const vaultPages = getHost().getPages();
  const version = getHost().getVersionView();
  // `getCachedCards` también devuelve la caché parcial (las tarjetas del
  // escaneo anterior) para las vistas que pueden pintar datos mientras se
  // completa un rescaneo incremental. El selector de mazos no puede usarla:
  // necesita la lista real de notas con tarjetas para que una tarjeta recién
  // creada aparezca sin reiniciar la aplicación (solo se reescanearán las
  // notas modificadas).
  const scanPages = flashcardScanPages(vaultPages);
  if (scanVault && !getHost().getLoader().isFresh(scanPages, version, flashcardPageFilter)) {
    // Sin caché hay que escanear; `scanVault=false` solo evita reescanear
    // cuando ya hay datos, no deja la lista atascada en "Escaneando".
    // El estado de carga se pinta antes de arrancar: con un vault vacío el
    // escaneo termina de forma síncrona y su render debe ser el último.
    showFlashcardPagesLoading();
    // Si ya hay un escaneo en curso, `load` engancha este `onDone` al task
    // existente en lugar de arrancar otro; así la lista no se queda en
    // "Escaneando" cuando la caché está desactualizada.
    getHost().runScan({
      order: getHost().getReviewOrder(),
      allowedTitles: flashcardPageFilter ?? undefined,
      onDone: () => renderFlashcardPagesFilter(false),
    });
    return;
  }

  const cached = getHost().getLoader().getCachedCards(scanPages, version, flashcardPageFilter);
  // Segunda pasada (`scanVault=false`): el índice derivado puede haber dejado
  // tarjetas en el manager sin poblar la caché del loader. Se pinta con lo que
  // hay en vez de volver a pedir un escaneo (bucle infinito → stack overflow).
  if (!cached && scanVault) return;

  // Si la caché es válida pero el manager aún no la tiene (por ejemplo, tras
  // abrir Ajustes antes que Flashcards), aplicarla sin volver a escanear.
  if (cached && getHost().getManager().getAllCards() !== cached) {
    const active = getHost().getManager().getCurrentCard();
    getHost().getManager().setDetectedCards(
      cached,
      getHost().getReviewOrder(),
      active ? { cardId: active.id, revealed: getHost().getManager().isRevealed() } : undefined
    );
  }

  const pages = getHost().getManager().getPagesWithCards();
  const pageByNormalizedTitle = new Map(
    pages.map((title) => [normalizeDeckTitle(title).toLowerCase(), title])
  );

  // El borrador puede contener notas que ya no existen (borradas o renombradas).
  // Se descartan para no conservar selecciones fantasma; si solo cambió el
  // separador (`::` → `→`), se traslada la selección al título actual.
  for (const title of [...flashcardPagesDraftSelection.keys()]) {
    const actualTitle = pageByNormalizedTitle.get(normalizeDeckTitle(title).toLowerCase());
    if (!actualTitle) {
      flashcardPagesDraftSelection.delete(title);
    } else if (actualTitle !== title) {
      const selected = flashcardPagesDraftSelection.get(title) as boolean;
      flashcardPagesDraftSelection.delete(title);
      flashcardPagesDraftSelection.set(actualTitle, selected);
    }
  }

  // El mazo activo manda: su selección se resuelve contra las notas que existen
  // ahora. Un mazo vacío significa "ninguna nota", nunca "todas".
  if (activeFlashcardDeckId) {
    const deck = activeFlashcardDeck();
    if (deck) {
      const resolved = resolveFlashcardDeckPageTitles(deck, pages);
      if (!flashcardDeckPageTitlesEqual(resolved, flashcardPageFilter ?? [])) {
        flashcardPageFilter = resolved;
        try {
          writeFlashcardPageFilter(localStorage, flashcardPageFilter);
        } catch {
          // El filtro sigue activo aunque no se pueda persistir.
        }
        getHost().getManager().setPageFilter(flashcardPageFilter);
      }
    }
  } else if (flashcardPageFilter !== null) {
    // Compatibilidad con el filtro antiguo (sin mazos): descartar notas que ya
    // no existen y resolver alias de separador (`::` → `→`).
    const validFilter = [
      ...new Set(
        flashcardPageFilter
          .map((title) => pageByNormalizedTitle.get(normalizeDeckTitle(title).toLowerCase()))
          .filter((title): title is string => Boolean(title))
      ),
    ];
    const filterChanged =
      validFilter.length !== flashcardPageFilter.length ||
      validFilter.some((title, index) => title !== flashcardPageFilter?.[index]);
    if (filterChanged) {
      flashcardPageFilter = flashcardPageFilter.length > 0 && validFilter.length === 0
        ? null
        : validFilter;
      try {
        writeFlashcardPageFilter(localStorage, flashcardPageFilter);
      } catch {
        // Igual que arriba: la sesión actual no depende de localStorage.
      }
      getHost().getManager().setPageFilter(flashcardPageFilter);
    }
  }

  if (pages.length === 0) {
    flashcardPagesList.replaceChildren();
    flashcardPagesTotalPages = 1;
    const empty = document.createElement("div");
    empty.className = "settings-help";
    empty.style.margin = "0";
    empty.innerText = "No se encontraron notas con flashcards en el vault. El mazo se guardará vacío.";
    flashcardPagesList.appendChild(empty);
    flashcardPagesContainer.hidden = false;
    const paginationEl = document.getElementById("flashcard-pages-pagination");
    if (paginationEl) paginationEl.hidden = true;
    updateFlashcardPagesDirtyState();
    return;
  }
  flashcardPagesContainer.hidden = false;

  // Las fechas se piden en segundo plano; al llegar se reordena el árbol.
  if (flashcardPagesSortMode.startsWith("created-")) {
    void fillFlashcardPagesCreatedTimes(pages).then((changed) => {
      if (changed) renderFlashcardDecksPreservingScroll();
    });
  }

  // Una sola pasada por las tarjetas: getCardCountForPage filtraba allCards
  // por cada nota (O(notas × tarjetas)) en cada render del selector.
  const cardStats = getHost().getManager().getCardStatsByPage();
  // El selector de mazos solo ofrece notas que pasan el filtro global.
  const tree = buildDeckTree(pages.filter((title) => pageInGlobalScope(title)), {
    cardCount: (title) => cardStats.get(title)?.total ?? 0,
  });
  sortDeckTree(tree, createFlashcardDeckComparator(tree));
  const search = searchDeckTree(tree, flashcardPagesSearchText);
  const visibleRoots = visibleDeckRoots(tree, search);

  // Se pagina por mazos raíz completos: así un mazo y sus hijos nunca quedan
  // separados entre dos páginas. Lo contraído no ocupa espacio.
  const totalPages = Math.max(1, Math.ceil(visibleRoots.length / FLASHCARD_PAGES_PER_PAGE));
  flashcardPagesTotalPages = totalPages;
  if (flashcardPagesCurrentPage > totalPages) flashcardPagesCurrentPage = totalPages;
  if (flashcardPagesCurrentPage < 1) flashcardPagesCurrentPage = 1;
  const start = (flashcardPagesCurrentPage - 1) * FLASHCARD_PAGES_PER_PAGE;
  const pageRoots = visibleRoots.slice(start, start + FLASHCARD_PAGES_PER_PAGE);
  const rows = flattenDeckRows(pageRoots, search, (nodeId) =>
    flashcardDeckCollapsed.has(nodeId)
  );

  const paginationEl = document.getElementById("flashcard-pages-pagination");
  const prevBtn = document.getElementById("flashcard-pages-prev") as HTMLButtonElement | null;
  const nextBtn = document.getElementById("flashcard-pages-next") as HTMLButtonElement | null;
  const pageInfoEl = document.getElementById("flashcard-pages-page-info") as HTMLSpanElement | null;

  if (totalPages > 1 && paginationEl) {
    paginationEl.hidden = false;
    if (prevBtn) prevBtn.disabled = flashcardPagesCurrentPage === 1;
    if (nextBtn) nextBtn.disabled = flashcardPagesCurrentPage === totalPages;
    if (pageInfoEl) pageInfoEl.textContent = `Página ${flashcardPagesCurrentPage} de ${totalPages}`;
  } else if (paginationEl) {
    paginationEl.hidden = true;
  }

  flashcardPagesList.replaceChildren();

  if (visibleRoots.length === 0) {
    flashcardPagesTotalPages = 1;
    if (paginationEl) paginationEl.hidden = true;
    const empty = document.createElement("div");
    empty.className = "settings-help";
    empty.style.margin = "0";
    empty.innerText = "No hay mazos ni notas que coincidan con la búsqueda.";
    flashcardPagesList.appendChild(empty);
    updateFlashcardPagesDirtyState();
    return;
  }

  rows.forEach(({ node, depth }) => {
    appendFlashcardDeckRow(node, depth, search.matched.has(node.id));
  });

  updateFlashcardPagesDirtyState();
}

btnFlashcardPagesSelectAll.addEventListener("click", () => {
  getHost().getManager().getPagesWithCards().forEach((title) => {
    flashcardPagesDraftSelection.set(title, true);
  });
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
});

btnFlashcardPagesSelectNone.addEventListener("click", () => {
  getHost().getManager().getPagesWithCards().forEach((title) => {
    flashcardPagesDraftSelection.set(title, false);
  });
  updateFlashcardPagesDirtyState();
  renderFlashcardDecksPreservingScroll();
});

btnFlashcardPagesSave.addEventListener("click", saveFlashcardPagesSelection);

flashcardActiveDeckSelect?.addEventListener("change", () => {
  runDeckAction(() =>
    activateFlashcardDeck(
      flashcardActiveDeckSelect.value ? flashcardActiveDeckSelect.value : null
    )
  );
});
flashcardDeckSwitcher?.addEventListener("change", () => {
  runDeckAction(() =>
    activateFlashcardDeck(
      flashcardDeckSwitcher.value ? flashcardDeckSwitcher.value : null
    )
  );
});
btnFlashcardDeckNew?.addEventListener("click", openNewFlashcardDeckEditor);
btnFlashcardDeckEditActive?.addEventListener("click", () => {
  const deckId = activeFlashcardDeckId;
  if (deckId) {
    runDeckAction(() => openFlashcardDeckEditorChecked(deckId, false));
  }
});
btnFlashcardDeckDeleteActive?.addEventListener("click", () => {
  const deckId = activeFlashcardDeckId;
  if (deckId) runDeckAction(() => removeFlashcardDeck(deckId));
});
btnFlashcardDeckCancel?.addEventListener("click", () => {
  if (activeFlashcardDeckId) openFlashcardDeckEditor(activeFlashcardDeckId, false);
  else closeFlashcardDeckEditor();
});
flashcardDeckNameInput?.addEventListener("input", () => {
  flashcardDeckEditorName = flashcardDeckNameInput.value;
  flashcardDeckEditorNameTouched = true;
  updateFlashcardPagesDirtyState();
});
flashcardDeckActivateOnSave?.addEventListener("change", () => {
  updateFlashcardPagesDirtyState();
});

/** Sincroniza el valor del selector de orden con el estado persistido. */
function syncFlashcardPagesSortValue(): void {
  if (flashcardPagesSort) {
    flashcardPagesSort.value = flashcardPagesSortMode;
    syncCustomSelect(flashcardPagesSort);
  }
}

if (flashcardPagesSearch) {
  flashcardPagesSearch.addEventListener("input", () => {
    flashcardPagesSearchText = flashcardPagesSearch.value.trim();
    // La búsqueda redefine los resultados: volver a la primera página.
    flashcardPagesCurrentPage = 1;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  });
}

if (flashcardPagesSort) {
  syncFlashcardPagesSortValue();
  flashcardPagesSort.addEventListener("change", () => {
    const selected = flashcardPagesSort.value;
    flashcardPagesSortMode =
      selected !== null && FLASHCARD_PAGES_SORT_MODES.includes(selected as FlashcardPagesSortMode)
        ? (selected as FlashcardPagesSortMode)
        : "title-asc";
    localStorage.setItem(FLASHCARD_PAGES_SORT_STORAGE_KEY, flashcardPagesSortMode);
    // Cambiar la clasificación reinicia el paginado desde la primera página.
    flashcardPagesCurrentPage = 1;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  });
}

document.getElementById("flashcard-pages-prev")?.addEventListener("click", () => {
  if (flashcardPagesCurrentPage > 1) {
    flashcardPagesCurrentPage--;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  }
});

document.getElementById("flashcard-pages-next")?.addEventListener("click", () => {
  // Usa el total ya calculado con la búsqueda aplicada; el vault completo no
  // sirve cuando la lista visible está filtrada.
  if (flashcardPagesCurrentPage < flashcardPagesTotalPages) {
    flashcardPagesCurrentPage++;
    renderFlashcardPagesFilter(false);
    flashcardPagesList.scrollTop = 0;
  }
});

/** Lee la selección del editor de mazos (siempre como lista explícita). */
function readFlashcardDeckEditorSelection(): string[] {
  return getHost().getManager().getPagesWithCards().filter((title) =>
    flashcardPagesDraftSelection.has(title)
      ? flashcardPagesDraftSelection.get(title)
      : flashcardPageDefaultState(title)
  );
}

/**
 * Selección efectiva del editor: lo marcado más las notas que siguen en el
 * vault pero no aparecen en el árbol por no tener tarjetas ahora mismo.
 */
function currentFlashcardDeckEditorTitles(): string[] {
  const selected = readFlashcardDeckEditorSelection();
  const editing = flashcardDeckEditorIsNew
    ? null
    : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  if (!editing) return selected;
  const existing = getHost().getPages().map((page) => page.title);
  return mergeFlashcardDeckSelection(
    selected,
    resolveFlashcardDeckPageTitles(editing, existing),
    existing,
    getHost().getManager().getPagesWithCards()
  );
}

/** Notas guardadas del mazo, resueltas contra el vault actual. */
function savedFlashcardDeckEditorTitles(deck: FlashcardDeck): string[] {
  return resolveFlashcardDeckPageTitles(
    deck,
    getHost().getPages().map((page) => page.title)
  );
}

/** Valida el borrador y habilita el botón Guardar si hay cambios. */
function updateFlashcardPagesDirtyState(): void {
  if (!btnFlashcardPagesSave || !flashcardPagesStatus) return;
  if (!flashcardDeckEditorOpen) {
    btnFlashcardPagesSave.disabled = true;
    flashcardPagesStatus.textContent = "";
    return;
  }

  const name = flashcardDeckNameInput?.value ?? flashcardDeckEditorName;
  const nameError = validateFlashcardDeckName(
    name,
    flashcardDeckFile.decks,
    flashcardDeckEditorIsNew ? undefined : flashcardDeckEditorId ?? undefined
  );
  const selected = currentFlashcardDeckEditorTitles();
  const editingDeck = flashcardDeckEditorIsNew
    ? null
    : findFlashcardDeck(flashcardDeckFile, flashcardDeckEditorId);
  const savedTitles = editingDeck
    ? savedFlashcardDeckEditorTitles(editingDeck)
    : null;
  const dirty = flashcardDeckEditorIsNew
    ? true
    : !editingDeck ||
      normalizeFlashcardDeckName(name) !== editingDeck.name ||
      !flashcardDeckPageTitlesEqual(selected, savedTitles ?? []);

  btnFlashcardPagesSave.disabled = Boolean(nameError) || !dirty;
  const pristineNewName =
    flashcardDeckEditorIsNew &&
    !flashcardDeckEditorNameTouched &&
    !normalizeFlashcardDeckName(name);
  flashcardPagesStatus.textContent = nameError && !pristineNewName
    ? nameError
    : dirty && !nameError
      ? translate("Cambios sin guardar")
      : "";
}

/** Guarda el mazo abierto en el editor. */
function saveFlashcardPagesSelection(): void {
  runDeckAction(() => saveFlashcardDeckEditor());
}

/** Cablea el panel de mazos con el resto de la aplicación. */
export function configureFlashcardDecksPanel(next: FlashcardDecksPanelHost): void {
  host = next;
  // Aplicar la selección guardada al arrancar para que la sesión respete el filtro.
  getHost().getManager().setPageFilter(flashcardPageFilter);
  if (flashcardActiveDeckSelect) migrateSelect(flashcardActiveDeckSelect);
  if (flashcardPagesSort) migrateSelect(flashcardPagesSort);
  if (flashcardDeckSwitcher) migrateSelect(flashcardDeckSwitcher);

  const reviewOrderSelect = document.getElementById("flashcard-review-order") as HTMLSelectElement | null;
  if (reviewOrderSelect) {
    reviewOrderSelect.value = getHost().getReviewOrder();
    reviewOrderSelect.addEventListener("change", () => {
      const value = reviewOrderSelect.value;
      if (value !== "new-first" && value !== "reviews-first" && value !== "mixed") return;
      getHost().setReviewOrder(value);
      localStorage.setItem("sinnotas-flashcard-review-order", value);
      if (getHost().isFlashcardsView()) getHost().startFlashcardsSession();
      showToast(translate("Orden de repaso actualizado."));
    });
    migrateSelect(reviewOrderSelect);
  }
}
