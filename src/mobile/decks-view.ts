/**
 * Editor de mazos de Mobile: piezas puras/DOM (etiqueta de estadísticas,
 * tarjeta de mazo, fila del árbol de notas) y el controlador `DeckEditor`
 * (formulario, borrador de selección, validación, guardado y borrado).
 * Extraído de `review-app.ts`.
 */
import { translate } from "../i18n";
import { statusIcon } from "../ui/status-icons";
import { DECK_SEPARATOR, normalizeDeckTitle } from "../deck-title";
import {
  addFlashcardDeck,
  deleteFlashcardDeck,
  findFlashcardDeck,
  mergeFlashcardDeckSelection,
  normalizeFlashcardDeckName,
  resolveFlashcardDeckPageTitles,
  updateFlashcardDeck,
  validateFlashcardDeckName,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import type { VaultStore } from "../store/vault";
import type { PageData } from "../types";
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
    toggle.appendChild(statusIcon(collapsed ? "chevronRight" : "chevronDown"));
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

/* ==================== EDITOR DE MAZOS ==================== */

/** Formulario del editor de mazos (hoja de notas). */
export interface DeckEditorRefs {
  notesSheet: HTMLElement;
  notesTitle: HTMLElement;
  deckNameInput: HTMLInputElement;
  deckNameError: HTMLElement;
  applyNotesButton: HTMLButtonElement;
  notesSearchInput: HTMLInputElement;
}

/**
 * Host del editor: la app aporta el formulario, el archivo de mazos, el
 * repositorio, la bóveda y las operaciones de refresco del repaso.
 */
export interface DeckEditorHost {
  refs: DeckEditorRefs;
  vault: Pick<VaultStore, "getActiveRootPath">;
  deckRepository: FlashcardDeckRepository;
  manager: Pick<FlashcardsManager, "getPagesWithCards">;
  getDeckFile(): FlashcardDeckFile;
  setDeckFile(file: FlashcardDeckFile): void;
  getPages(): PageData[];
  getActiveDeckId(): string | null;
  setActiveDeckId(id: string | null): void;
  isBusy(): boolean;
  translate(text: string): string;
  toast(message: string): void;
  /**
   * Confirmación de borrado en dos pasos: la primera llamada deja el mazo
   * pendiente (la lista pinta «Confirmar») y devuelve `false`; la segunda
   * limpia el pendiente y devuelve `true`.
   */
  confirmDelete(deckId: string): boolean;
  /** Pinta las notas del mazo (paginadas). */
  renderNotesList(options?: { resetScroll?: boolean }): void;
  openDecks(): void;
  closeDecks(): void;
  /** Pinta la lista de mazos con el borrado pendiente de confirmar. */
  renderDecksList(): void;
  /** Aplica al repaso el mazo activo (o todas las notas). */
  applyActiveDeckFilter(): void;
  updateDeckIndicators(): void;
  render(): void;
  syncOverlayState(): void;
}

/**
 * Estado y operaciones del editor de mazos de Mobile: apertura del formulario,
 * borrador de selección de notas, validación del nombre, guardado con rollback
 * del archivo si falla y borrado en dos pasos («Eliminar» → «Confirmar»).
 */
export class DeckEditor {
  private deckEditorId: string | null = null;
  private deckEditorIsNew = false;
  /** ¿El usuario ya escribió en el nombre? Evita el error de campo vacío al abrir un mazo nuevo. */
  private deckNameTouched = false;
  private notesDraft = new Map<string, boolean>();
  private notesSearch = "";
  private notesPage = 1;
  private notesTotalPages = 1;
  private notesRenderToken = 0;
  private readonly notesCollapsed = new Set<string>();

  constructor(private readonly host: DeckEditorHost) {}

  /* ---------- Apertura y cierre ---------- */

  openDeckEditor(deckId: string): void {
    const deck = findFlashcardDeck(this.host.getDeckFile(), deckId);
    if (!deck) return;
    const pages = this.host.manager.getPagesWithCards();
    this.notesDraft = notesDraftFromDeck(deck.pageTitles, pages);
    this.deckEditorId = deck.id;
    this.deckEditorIsNew = false;
    this.deckNameTouched = true;
    this.notesSearch = "";
    this.notesPage = 1;
    this.host.refs.notesSearchInput.value = "";
    this.host.refs.notesTitle.textContent = this.host.translate("Editar mazo");
    this.host.refs.deckNameInput.value = deck.name;
    this.host.refs.deckNameError.textContent = "";
    this.host.refs.applyNotesButton.textContent = this.host.translate("Guardar mazo");
    this.host.renderNotesList({ resetScroll: true });
    this.validateDeckEditorName();
    this.host.closeDecks();
    this.host.refs.notesSheet.hidden = false;
    this.host.syncOverlayState();
  }

  openNewDeckEditor(): void {
    const pages = this.host.manager.getPagesWithCards();
    this.notesDraft = notesDraftAllSelected(pages);
    this.deckEditorId = null;
    this.deckEditorIsNew = true;
    this.deckNameTouched = false;
    this.notesSearch = "";
    this.notesPage = 1;
    this.host.refs.notesSearchInput.value = "";
    this.host.refs.notesTitle.textContent = this.host.translate("Nuevo mazo");
    this.host.refs.deckNameInput.value = "";
    this.host.refs.deckNameError.textContent = "";
    this.host.refs.applyNotesButton.textContent = this.host.translate("Crear mazo");
    this.host.renderNotesList({ resetScroll: true });
    this.validateDeckEditorName();
    this.host.closeDecks();
    this.host.refs.notesSheet.hidden = false;
    this.host.syncOverlayState();
  }

  closeNotes(): void {
    // Invalida los lotes de render pendientes si se cierra a mitad de página.
    this.notesRenderToken++;
    // Si el cierre viene del editor de mazos, volver a la sección de Mazos
    // (antes caía en Repaso porque la sección se había desmontado).
    const wasDeckEditor = this.deckEditorIsNew || this.deckEditorId !== null;
    this.deckEditorId = null;
    this.deckEditorIsNew = false;
    this.host.refs.notesSheet.hidden = true;
    this.host.syncOverlayState();
    if (wasDeckEditor) this.host.openDecks();
  }

  /* ---------- Nombre ---------- */

  markNameTouched(): void {
    this.deckNameTouched = true;
  }

  /** Valida el nombre en el formulario; pinta el error y deshabilita guardar. */
  validateDeckEditorName(): string | null {
    const result = validateDeckEditorName({
      value: this.host.refs.deckNameInput.value,
      decks: this.host.getDeckFile().decks,
      editingId: this.deckEditorIsNew ? undefined : this.deckEditorId ?? undefined,
      isNew: this.deckEditorIsNew,
      touched: this.deckNameTouched,
    });
    this.host.refs.deckNameError.textContent =
      result.showError && result.error ? this.host.translate(result.error) : "";
    this.host.refs.applyNotesButton.disabled = Boolean(result.error);
    return result.error;
  }

  /* ---------- Borrador de notas ---------- */

  setSearch(value: string): void {
    this.notesSearch = value;
    // La búsqueda redefine la lista visible: volver a la primera página.
    this.notesPage = 1;
  }

  getSearch(): string {
    return this.notesSearch;
  }

  isCollapsed(id: string): boolean {
    return this.notesCollapsed.has(id);
  }

  toggleCollapsed(id: string): void {
    if (this.notesCollapsed.has(id)) this.notesCollapsed.delete(id);
    else this.notesCollapsed.add(id);
  }

  isDraftSelected(title: string): boolean {
    return this.notesDraft.get(title) ?? false;
  }

  getNotesPage(): number {
    return this.notesPage;
  }

  setNotesPagination(current: number, total: number): void {
    this.notesPage = current;
    this.notesTotalPages = total;
  }

  /** Cambia de página si es posible; devuelve si hay que repintar. */
  changeNotesPage(delta: 1 | -1): boolean {
    const next = this.notesPage + delta;
    if (next < 1 || next > this.notesTotalPages) return false;
    this.notesPage = next;
    return true;
  }

  nextNotesRenderToken(): number {
    return ++this.notesRenderToken;
  }

  isNotesRenderToken(token: number): boolean {
    return token === this.notesRenderToken;
  }

  setAllNotesSelected(selected: boolean): void {
    applyAllNotesSelection(this.notesDraft, this.host.manager.getPagesWithCards(), selected);
    this.host.renderNotesList();
  }

  /** Marca un mazo completo, incluidos todos sus mazos y notas hijas. */
  setDeckSelected(node: DeckNode, selected: boolean): void {
    applyDeckSelection(this.notesDraft, node, selected);
    this.host.renderNotesList();
  }

  /* ---------- Guardar y borrar ---------- */

  async saveDeckFromEditor(): Promise<void> {
    if (this.host.isBusy() || this.host.refs.notesSheet.hidden) return;
    const name = normalizeFlashcardDeckName(this.host.refs.deckNameInput.value);
    this.deckNameTouched = true;
    const error = this.validateDeckEditorName();
    if (error) {
      this.host.refs.deckNameError.textContent = this.host.translate(error);
      return;
    }

    const pages = this.host.manager.getPagesWithCards();
    const selected = pages.filter((title) => this.notesDraft.get(title) ?? false);
    const previousDeck = this.deckEditorIsNew
      ? null
      : findFlashcardDeck(this.host.getDeckFile(), this.deckEditorId);
    const existingTitles = this.host.getPages().map((page) => page.title);
    // Conservar notas del mazo que siguen existiendo pero no aparecen en el
    // editor porque ahora no tienen tarjetas.
    const pageTitles = previousDeck
      ? mergeFlashcardDeckSelection(
          selected,
          resolveFlashcardDeckPageTitles(previousDeck, existingTitles),
          existingTitles,
          pages
        )
      : selected;
    const previousFile = this.host.getDeckFile();
    let target: FlashcardDeck;
    if (this.deckEditorIsNew) {
      const added = addFlashcardDeck(this.host.getDeckFile(), name, pageTitles);
      this.host.setDeckFile(added.file);
      target = added.deck;
    } else if (this.deckEditorId) {
      this.host.setDeckFile(
        updateFlashcardDeck(this.host.getDeckFile(), this.deckEditorId, {
          name,
          pageTitles,
        })
      );
      target =
        findFlashcardDeck(this.host.getDeckFile(), this.deckEditorId) ??
        this.host.getDeckFile().decks[this.host.getDeckFile().decks.length - 1];
    } else {
      return;
    }

    try {
      this.host.setDeckFile(
        await this.host.deckRepository.save(
          this.host.vault.getActiveRootPath(),
          this.host.getDeckFile()
        )
      );
    } catch (saveError) {
      this.host.setDeckFile(previousFile);
      this.host.toast(
        saveError instanceof Error
          ? saveError.message
          : "No se pudo guardar el mazo."
      );
      return;
    }

    const saved =
      findFlashcardDeck(this.host.getDeckFile(), target.id) ??
      this.host.getDeckFile().decks.find(
        (deck) =>
          normalizeDeckTitle(deck.name).toLowerCase() ===
          normalizeDeckTitle(name).toLowerCase()
      );
    if (!saved) {
      this.host.toast(this.host.translate("No se pudo guardar el mazo."));
      return;
    }

    // Guardar un mazo lo deja activo: es la forma más directa de repasarlo.
    this.host.setActiveDeckId(saved.id);
    this.host.deckRepository.setActiveDeckId(this.host.vault.getActiveRootPath(), saved.id);
    this.host.applyActiveDeckFilter();
    this.deckEditorId = saved.id;
    this.deckEditorIsNew = false;
    this.closeNotes();
    this.host.render();
    this.host.toast(`Mazo «${saved.name}» guardado`);
  }

  async deleteDeck(deckId: string): Promise<void> {
    const deck = findFlashcardDeck(this.host.getDeckFile(), deckId);
    if (!deck) return;
    if (!this.host.confirmDelete(deckId)) {
      this.host.toast(this.host.translate("Pulsa «Confirmar» para eliminar el mazo."));
      return;
    }

    const previousFile = this.host.getDeckFile();
    const wasActive = this.host.getActiveDeckId() === deckId;
    this.host.setDeckFile(deleteFlashcardDeck(this.host.getDeckFile(), deckId));
    if (wasActive) {
      this.host.setActiveDeckId(null);
      this.host.deckRepository.setActiveDeckId(this.host.vault.getActiveRootPath(), null);
    }
    try {
      this.host.setDeckFile(
        await this.host.deckRepository.save(
          this.host.vault.getActiveRootPath(),
          this.host.getDeckFile()
        )
      );
    } catch (saveError) {
      this.host.setDeckFile(previousFile);
      if (wasActive) {
        this.host.setActiveDeckId(deckId);
        this.host.deckRepository.setActiveDeckId(this.host.vault.getActiveRootPath(), deckId);
      }
      this.host.renderDecksList();
      this.host.toast(
        saveError instanceof Error
          ? saveError.message
          : "No se pudo eliminar el mazo."
      );
      return;
    }

    if (wasActive) {
      this.host.applyActiveDeckFilter();
      this.host.render();
    }
    this.host.renderDecksList();
    this.host.updateDeckIndicators();
    this.host.toast(`Mazo «${deck.name}» eliminado`);
  }
}
