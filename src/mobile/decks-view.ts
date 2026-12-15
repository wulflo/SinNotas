/**
 * Piezas puras/DOM del editor de mazos de Mobile: etiqueta de estadísticas y
 * tarjeta de mazo. Extraídas de `review-app.ts`.
 */
import { translate } from "../i18n";
import type { FlashcardDeck } from "../store/flashcard-decks";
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
