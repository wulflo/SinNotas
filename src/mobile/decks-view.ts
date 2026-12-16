/**
 * Piezas puras/DOM del editor de mazos de Mobile: etiqueta de estadísticas y
 * tarjeta de mazo. Extraídas de `review-app.ts`.
 */
import { translate } from "../i18n";
import { DECK_SEPARATOR, normalizeDeckTitle } from "../deck-title";
import {
  normalizeFlashcardDeckName,
  validateFlashcardDeckName,
  type FlashcardDeck,
} from "../store/flashcard-decks";
import {
  collectDeckPageTitles,
  getDeckSelectionState,
  type DeckNode,
} from "../views/flashcard-decks";
import { FlashcardsManager, type FlashcardPageStats } from "../views/flashcards-manager";

/** «12 tarjetas · 3 pendientes» (o «Sin tarjetas»). */
export function deckStatsLabel(stats: FlashcardPageStats): string {
  if (stats.total === 0) return translate("Sin tarjetas");
  const cards = translate(stats.total === 1 ? "tarjeta" : "tarjetas");
  const pending = translate(stats.due === 1 ? "pendiente" : "pendientes");
  return `${stats.total} ${cards} · ${stats.due} ${pending}`;
}

export function allDeckStats(
  statsByPage: ReadonlyMap<string, FlashcardPageStats>
): FlashcardPageStats {
  return FlashcardsManager.sumAllCardStats(statsByPage);
}

export interface DeckCardOptions {
  deck: FlashcardDeck | null;
  stats: FlashcardPageStats;
  active: boolean;
  /** Mazo pendiente de confirmar borrado. */
  pendingDeleteId: string | null;
}

/** Tarjeta de mazo (o «Todos»): activar, editar y eliminar. */
export function createDeckCard(options: DeckCardOptions): HTMLElement {
  const { deck, stats, active, pendingDeleteId } = options;
  const name = deck?.name ?? "Todos";
  const card = document.createElement("div");
  card.className = "mobile-deck-card";
  card.classList.toggle("is-active", active);
  card.setAttribute("role", "listitem");

  const main = document.createElement("button");
  main.type = "button";
  main.className = "mobile-deck-card-main";
  main.dataset.deckAction = "activate";
  if (deck) main.dataset.deckId = deck.id;
  main.setAttribute(
    "aria-label",
    active ? `${name}, mazo activo` : `Activar el mazo ${name}`
  );

  const title = document.createElement("span");
  title.className = "mobile-deck-card-title";
  const titleText = document.createElement("span");
  titleText.textContent = name;
  title.appendChild(titleText);
  if (active) {
    const badge = document.createElement("span");
    badge.className = "mobile-deck-card-badge";
    badge.textContent = translate("ACTIVO");
    title.appendChild(badge);
  }
  main.appendChild(title);

  const detail = document.createElement("small");
  detail.className = "mobile-deck-card-stats";
  detail.textContent = deckStatsLabel(stats);
  main.appendChild(detail);
  card.appendChild(main);

  if (deck) {
    const actions = document.createElement("div");
    actions.className = "mobile-deck-card-actions";

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "mobile-deck-card-action";
    edit.dataset.deckAction = "edit";
    edit.dataset.deckId = deck.id;
    edit.textContent = translate("Editar");
    actions.appendChild(edit);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "mobile-deck-card-action is-danger";
    remove.dataset.deckAction = "delete";
    remove.dataset.deckId = deck.id;
    remove.textContent =
      pendingDeleteId === deck.id ? translate("Confirmar") : translate("Eliminar");
    actions.appendChild(remove);

    card.appendChild(actions);
  }

  return card;
}

export interface DeckRowHost {
  getNotesList(): HTMLElement;
  isCollapsed(id: string): boolean;
  toggleCollapsed(id: string): void;
  isDraftSelected(title: string): boolean;
  setDeckSelected(node: DeckNode, selected: boolean): void;
  rerender(): void;
  translate(text: string): string;
}

/** Fila del árbol de notas de un mazo (checkbox de tres estados + contador). */
export function appendDeckRow(
  node: DeckNode,
  depth: number,
  matchedBySearch: boolean,
  host: DeckRowHost
): void {
  const row = document.createElement("div");
  row.className = "mobile-deck-row";
  row.classList.toggle("is-search-match", matchedBySearch);
  row.style.setProperty("--deck-depth", String(depth));
  row.setAttribute("role", "treeitem");
  row.setAttribute("aria-level", String(depth + 1));
  row.title = node.path.join(DECK_SEPARATOR);

  if (node.children.length > 0) {
    const collapsed = host.isCollapsed(node.id);
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "mobile-deck-toggle";
    toggle.setAttribute("aria-label", host.translate(collapsed ? "Expandir mazo" : "Contraer mazo"));
    toggle.setAttribute("aria-expanded", String(!collapsed));
    toggle.textContent = collapsed ? "▸" : "▾";
    toggle.addEventListener("click", () => {
      host.toggleCollapsed(node.id);
      host.rerender();
    });
    row.appendChild(toggle);
  } else {
    const spacer = document.createElement("span");
    spacer.className = "mobile-deck-toggle is-placeholder";
    spacer.setAttribute("aria-hidden", "true");
    row.appendChild(spacer);
  }

  const label = document.createElement("label");
  label.className = "mobile-deck-label";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  const state = getDeckSelectionState(node, (title) => host.isDraftSelected(title));
  checkbox.checked = state === "checked";
  checkbox.indeterminate = state === "indeterminate";
  checkbox.setAttribute("aria-label", node.path.join(DECK_SEPARATOR));
  checkbox.addEventListener("change", () => {
    host.setDeckSelected(node, checkbox.checked);
  });
  label.appendChild(checkbox);

  const name = document.createElement("span");
  name.className = "mobile-deck-name";
  name.textContent = node.name;
  label.appendChild(name);
  row.appendChild(label);

  const detail = document.createElement("small");
  detail.className = "mobile-deck-count";
  detail.textContent =
    node.totalPageCount > 1
      ? `${node.totalCardCount} ${host.translate("tarjetas")} · ${node.totalPageCount} ${host.translate("notas")}`
      : `${node.totalCardCount} ${host.translate(node.totalCardCount === 1 ? "tarjeta" : "tarjetas")}`;
  row.appendChild(detail);

  host.getNotesList().appendChild(row);
}

/** Marca en el borrador todas las notas indicadas. */
export function applyAllNotesSelection(
  draft: Map<string, boolean>,
  titles: readonly string[],
  selected: boolean
): void {
  titles.forEach((title) => draft.set(title, selected));
}

/** Marca un mazo completo (incluidas sus notas hijas) en el borrador. */
export function applyDeckSelection(
  draft: Map<string, boolean>,
  node: DeckNode,
  selected: boolean
): void {
  for (const title of collectDeckPageTitles(node)) draft.set(title, selected);
}

export interface DeckIndicatorElements {
  name: HTMLElement;
  badge: HTMLElement;
}

/** Nombre del mazo activo, insignia de mazos y etiquetas accesibles del chip. */
export function updateDeckIndicators(
  elements: DeckIndicatorElements,
  deckName: string | null,
  deckCount: number
): void {
  elements.name.textContent = deckName ?? "Todos";
  elements.badge.hidden = deckCount === 0;
  elements.badge.textContent = deckCount > 0 ? String(deckCount) : "";
  const chip = elements.name.closest<HTMLElement>(".mobile-deck-chip");
  if (!chip) return;
  chip.title = deckName ? `Mazo activo: ${deckName}` : "Repasando todas las notas";
  chip.setAttribute(
    "aria-label",
    deckName
      ? `Mazos de repaso. Mazo activo: ${deckName}`
      : "Mazos de repaso. Todas las notas"
  );
}

export interface DecksListOptions {
  container: HTMLElement;
  decks: readonly FlashcardDeck[];
  activeDeckId: string | null;
  statsByPage: ReadonlyMap<string, FlashcardPageStats>;
  availableTitles: readonly string[];
  createCard(deck: FlashcardDeck | null, stats: FlashcardPageStats, active: boolean): HTMLElement;
  allStats(statsByPage: ReadonlyMap<string, FlashcardPageStats>): FlashcardPageStats;
  deckStats(
    deck: FlashcardDeck,
    availableTitles: readonly string[],
    statsByPage: ReadonlyMap<string, FlashcardPageStats>
  ): FlashcardPageStats;
  translate(text: string): string;
}

/** Lista de mazos ordenada por nombre, con «Todos» primero. */
export function renderDecksList(options: DecksListOptions): void {
  const { container, decks, activeDeckId, statsByPage, availableTitles } = options;
  const sorted = [...decks].sort((left, right) =>
    left.name.localeCompare(right.name, "es", { sensitivity: "base" })
  );
  container.replaceChildren();
  container.appendChild(
    options.createCard(null, options.allStats(statsByPage), activeDeckId === null)
  );
  for (const deck of sorted) {
    container.appendChild(
      options.createCard(
        deck,
        options.deckStats(deck, availableTitles, statsByPage),
        activeDeckId === deck.id
      )
    );
  }
  if (decks.length === 0) {
    const empty = document.createElement("p");
    empty.className = "mobile-notes-empty";
    empty.textContent = options.translate(
      "Todavía no hay mazos personalizados. Crea uno con “+ Nuevo mazo”."
    );
    container.appendChild(empty);
  }
}

export interface DeckNameInput {
  value: string;
  decks: readonly FlashcardDeck[];
  /** Mazo en edición (undefined al crear). */
  editingId?: string;
  isNew: boolean;
  /** El usuario ya tocó el nombre (no ocultar errores). */
  touched: boolean;
}

export interface DeckNameResult {
  name: string;
  error: string | null;
  /** Mostrar el error: no ocultar el aviso en un mazo nuevo aún sin nombre. */
  showError: boolean;
}

/** Valida el nombre del mazo en el editor de Mobile. */
export function validateDeckEditorName(input: DeckNameInput): DeckNameResult {
  const name = normalizeFlashcardDeckName(input.value);
  const error = validateFlashcardDeckName(
    name,
    input.decks,
    input.isNew ? undefined : input.editingId ?? undefined
  );
  const pristineNewName = input.isNew && !input.touched && !name;
  return { name, error, showError: Boolean(error) && !pristineNewName };
}

/** Borrador de selección de notas a partir de las notas del mazo. */
export function notesDraftFromDeck(
  pageTitles: readonly string[],
  available: readonly string[]
): Map<string, boolean> {
  const selected = new Set(pageTitles.map((title) => normalizeDeckTitle(title).toLowerCase()));
  return new Map(
    available.map((title) => [title, selected.has(normalizeDeckTitle(title).toLowerCase())])
  );
}

/** Borrador con todas las notas seleccionadas. */
export function notesDraftAllSelected(available: readonly string[]): Map<string, boolean> {
  return new Map(available.map((title) => [title, true]));
}
