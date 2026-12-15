/**
 * Tabla del Listado de tarjetas: fila, selección y menú contextual.
 * Extraída de `desktop.ts` con un `Host` para el estado de selección y las
 * acciones del mazo.
 */
import { translate } from "../i18n";
import type { Flashcard } from "../types";
import {
  formatFlashcardDate,
  flashcardTypeLabel,
  plainFlashcardPreview,
} from "./flashcard-explorer-format";
import {
  updateFlashcardExplorerSelection,
  type FlashcardExplorerColumnId,
} from "./flashcard-explorer-state";
import { flashcardStateBucket } from "./flashcard-filters";

export const EXPLORER_MENU_ICONS = {
  note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>',
  focus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v3M12 18v3M3 12h3M18 12h3"></path><circle cx="12" cy="12" r="5"></circle><circle cx="12" cy="12" r="1.5"></circle></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>',
  suspend: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14M15 5v14"></path></svg>',
  reactivate: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 11 7-11 7z"></path></svg>',
  delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"></path><path d="M10 11v5M14 11v5"></path></svg>',
} as const;

export interface ExplorerTableHost {
  isSelected(cardId: string): boolean;
  getSelection(): ReadonlySet<string>;
  getAnchor(): string | null;
  getVisibleIds(): readonly string[];
  setSelection(ids: ReadonlySet<string>, anchor: string | null): void;
  refreshSelection(): void;
  getCardById(id: string): Flashcard | undefined;
  loadPage(title: string): void;
  openBlock(card: Flashcard): void;
  editCard(card: Flashcard): void;
  setSuspended(cards: readonly Flashcard[], suspended: boolean): void;
  remove(cards: readonly Flashcard[]): void;
}

let explorerContextMenu: HTMLDivElement | null = null;

/** Marca compacta de sanguijuela: icono con nombre accesible, no una píldora. */
function createLeechBadge(): HTMLElement {
  const badge = document.createElement("span");
  badge.className = "flashcard-explorer-leech";
  badge.title = translate("Sanguijuela");
  badge.setAttribute("aria-label", translate("Sanguijuela"));
  badge.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 2l1.5 2M16 2l-1.5 2M9 7h6a4 4 0 0 1 4 4v2a7 7 0 0 1-14 0v-2a4 4 0 0 1 4-4z"></path><path d="M3 11h3M18 11h3M4 16h3M17 16h3M12 8v11"></path></svg>';
  return badge;
}

function createFlashcardStateChip(card: Flashcard): HTMLElement {
  const bucket = flashcardStateBucket(card);
  const labels: Record<string, string> = {
    new: "Nueva",
    learning: "En aprendizaje",
    young: "Joven",
    mature: "Madura",
    suspended: "Suspendida",
  };
  const chip = document.createElement("span");
  chip.className = `flashcard-state-chip is-${bucket}`;
  chip.textContent = translate(labels[bucket] ?? bucket);
  return chip;
}

/** Una fila de la tabla: una tarjeta por línea. */
export function createFlashcardExplorerRow(
  card: Flashcard,
  host: ExplorerTableHost
): HTMLElement {
  const row = document.createElement("div");
  row.className = "flashcard-explorer-row";
  row.dataset.cardId = card.id;
  row.tabIndex = 0;
  row.setAttribute("role", "row");
  row.classList.toggle("is-selected", host.isSelected(card.id));
  row.classList.toggle("is-suspended", Boolean(card.suspended));
  row.classList.toggle("is-leeched", Boolean(card.leeched));

  const appendCell = (
    column: FlashcardExplorerColumnId,
    content?: Node | string
  ): HTMLElement => {
    const cell = document.createElement("div");
    cell.className = `flashcard-explorer-cell cell-${column}`;
    cell.dataset.col = column;
    cell.setAttribute("role", "cell");
    if (typeof content === "string") cell.textContent = content;
    else if (content) cell.appendChild(content);
    row.appendChild(cell);
    return cell;
  };

  const cardCell = appendCell("card");
  const preview = document.createElement("span");
  preview.className = "flashcard-explorer-card-text";
  preview.textContent = plainFlashcardPreview(card);
  cardCell.appendChild(preview);
  if (card.leeched) cardCell.appendChild(createLeechBadge());

  appendCell("page", card.pageTitle);
  appendCell("type", flashcardTypeLabel(card));
  appendCell("state").appendChild(createFlashcardStateChip(card));
  appendCell("due", formatFlashcardDate(card.dueDate));
  appendCell("last", formatFlashcardDate(card.fsrs.lastReviewDate));
  appendCell("created", formatFlashcardDate(card.createdAt));

  row.addEventListener("click", (event) => {
    // El clic izquierdo solo selecciona; el menú es del clic derecho.
    selectCard(card, event, host);
  });
  row.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    if (!host.isSelected(card.id)) {
      host.setSelection(new Set([card.id]), card.id);
      host.refreshSelection();
    }
    openExplorerMenuAt(event.clientX, event.clientY, host);
  });
  row.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    selectCard(card, { ctrlKey: false, metaKey: false, shiftKey: false }, host);
    const box = row.getBoundingClientRect();
    openExplorerMenuAt(box.left + 24, box.top + box.height / 2, host);
  });
  return row;
}

function selectCard(
  card: Flashcard,
  event: Pick<MouseEvent, "ctrlKey" | "metaKey" | "shiftKey">,
  host: ExplorerTableHost
): void {
  const selection = updateFlashcardExplorerSelection(
    { ids: host.getSelection(), anchor: host.getAnchor() },
    host.getVisibleIds(),
    card.id,
    event
  );
  host.setSelection(selection.ids, selection.anchor);
  host.refreshSelection();
}

function selectedCards(host: ExplorerTableHost): Flashcard[] {
  return [...host.getSelection()]
    .map((id) => host.getCardById(id))
    .filter((card): card is Flashcard => Boolean(card));
}

/** Cierra el menú contextual del Listado si está abierto. */
export function hideExplorerContextMenu(): void {
  explorerContextMenu?.remove();
  explorerContextMenu = null;
}

interface ExplorerMenuItem {
  label: string;
  icon: keyof typeof EXPLORER_MENU_ICONS;
  danger?: boolean;
  disabled?: boolean;
  action: () => void;
}

function menuItems(cards: Flashcard[], host: ExplorerTableHost): ExplorerMenuItem[] {
  if (cards.length > 1) {
    const suspended = cards.filter((card) => card.suspended);
    const active = cards.filter((card) => !card.suspended);
    const items: ExplorerMenuItem[] = [
      {
        label: translate("Suspender"),
        icon: "suspend",
        disabled: active.length === 0,
        action: () => host.setSuspended(active, true),
      },
      {
        label: translate("Reactivar"),
        icon: "reactivate",
        disabled: suspended.length === 0,
        action: () => host.setSuspended(suspended, false),
      },
    ];
    items.push({
      label: `${translate("Eliminar tarjeta")} (${cards.length})`,
      icon: "delete",
      danger: true,
      action: () => host.remove(cards),
    });
    return items;
  }

  const card = cards[0];
  const items: ExplorerMenuItem[] = [
    { label: translate("Ver nota"), icon: "note", action: () => host.loadPage(card.pageTitle) },
    { label: translate("Ver flashcards en su nota"), icon: "focus", action: () => host.openBlock(card) },
    {
      label:
        card.cardType === "image-occlusion"
          ? translate("Editar oclusión")
          : translate("Editar tarjeta"),
      icon: "edit",
      action: () => host.editCard(card),
    },
  ];
  if (card.suspended) {
    items.push({ label: translate("Reactivar"), icon: "reactivate", action: () => host.setSuspended([card], false) });
  } else {
    items.push({ label: translate("Suspender"), icon: "suspend", action: () => host.setSuspended([card], true) });
  }
  items.push({ label: translate("Eliminar tarjeta"), icon: "delete", danger: true, action: () => host.remove([card]) });
  return items;
}

/** Menú contextual tokenizado: acciones simples o de lote si hay selección. */
export function openExplorerMenuAt(x: number, y: number, host: ExplorerTableHost): void {
  const cards = selectedCards(host);
  if (cards.length === 0) return;
  hideExplorerContextMenu();
  const menu = document.createElement("div");
  menu.className = "custom-context-menu flashcard-explorer-menu";
  menu.setAttribute("role", "menu");
  menu.style.display = "flex";

  for (const entry of menuItems(cards, host)) {
    const item = document.createElement("div");
    item.className = `menu-item${entry.danger ? " is-danger" : ""}${entry.disabled ? " is-disabled" : ""}`;
    item.setAttribute("role", "menuitem");
    item.setAttribute("aria-disabled", String(Boolean(entry.disabled)));
    item.tabIndex = 0;
    const icon = document.createElement("span");
    icon.className = "flashcard-explorer-menu-icon";
    icon.innerHTML = EXPLORER_MENU_ICONS[entry.icon];
    const label = document.createElement("span");
    label.textContent = entry.label;
    item.append(icon, label);
    const run = (): void => {
      if (entry.disabled) return;
      hideExplorerContextMenu();
      entry.action();
    };
    item.addEventListener("click", run);
    item.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      run();
    });
    menu.appendChild(item);
  }

  document.body.appendChild(menu);
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - box.width - 10))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - box.height - 10))}px`;
  explorerContextMenu = menu;
  menu.querySelector<HTMLElement>(".menu-item")?.focus();
}

/** Cierra el menú al hacer clic fuera o con Escape (una sola vez). */
export function installExplorerMenuDismissal(): void {
  document.addEventListener("pointerdown", (event) => {
    if (explorerContextMenu && !explorerContextMenu.contains(event.target as Node)) {
      hideExplorerContextMenu();
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && explorerContextMenu) hideExplorerContextMenu();
  });
}
