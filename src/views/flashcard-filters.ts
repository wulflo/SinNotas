/**
 * Filtros del explorador de tarjetas.
 *
 * Misma forma que el árbol de «Todas las páginas»: grupos anidados con
 * conector AND/OR y hojas por campo. Aquí los campos son del estado de la
 * tarjeta (madurez, suspensión, sanguijuela, vencimiento), no propiedades YAML.
 */
import type { Flashcard } from "../types";
import { parseIsoMs } from "./flashcards-manager";

export type FlashcardFilterLogic = "and" | "or";

export const FLASHCARD_FILTER_FIELDS = ["state", "suspended", "leeched", "due"] as const;
export type FlashcardFilterField = (typeof FLASHCARD_FILTER_FIELDS)[number];

/** Valores admitidos por campo (la UI los traduce). */
export const FLASHCARD_FILTER_VALUES: Record<FlashcardFilterField, readonly string[]> = {
  state: ["new", "learning", "young", "mature", "suspended"],
  suspended: ["yes", "no"],
  leeched: ["yes"],
  due: ["due", "not-due"],
};

export type FlashcardFilterNode =
  | { kind: "filter"; id: string; field: FlashcardFilterField; value: string }
  | { kind: "group"; id: string; logic: FlashcardFilterLogic; children: FlashcardFilterNode[] };

/** Topes defensivos: un almacenamiento manipulado no infla el árbol. */
export const FLASHCARD_FILTER_MAX_DEPTH = 4;
export const FLASHCARD_FILTER_MAX_NODES = 100;

/** Umbral de tarjeta madura (Anki/FSRS): 21 días de intervalo. */
export const MATURE_INTERVAL_DAYS = 21;

export type FlashcardStateBucket = "new" | "learning" | "young" | "mature" | "suspended";

/** Clasifica la tarjeta en nueva, en aprendizaje, joven, madura o suspendida. */
export function flashcardStateBucket(card: Flashcard): FlashcardStateBucket {
  // Suspender es un estado propio: oculta el de programación mientras dura.
  if (card.suspended) return "suspended";
  const state = card.fsrs.state;
  if (state === 1 || state === 3) return "learning";
  if (state !== 2) return "new";
  return (card.lastIntervalDays || 0) >= MATURE_INTERVAL_DAYS ? "mature" : "young";
}

/** Vencida ahora (sin fecha de vencimiento se considera disponible). */
export function flashcardIsDue(card: Flashcard, now = Date.now()): boolean {
  const due = card.dueMs ?? (card.dueDate ? parseIsoMs(card.dueDate) : Number.NaN);
  return !Number.isFinite(due) || due <= now;
}

function matchesLeaf(
  card: Flashcard,
  field: FlashcardFilterField,
  value: string,
  now: number
): boolean {
  switch (field) {
    case "state":
      return flashcardStateBucket(card) === value;
    case "suspended":
      return Boolean(card.suspended) === (value === "yes");
    case "leeched":
      return Boolean(card.leeched);
    case "due":
      return flashcardIsDue(card, now) === (value === "due");
  }
}

/** ¿La tarjeta cumple el árbol? Un grupo vacío no restringe nada. */
export function matchesFlashcardFilter(
  card: Flashcard,
  node: FlashcardFilterNode,
  now = Date.now()
): boolean {
  if (node.kind === "filter") {
    return matchesLeaf(card, node.field, node.value, now);
  }
  if (node.children.length === 0) return true;
  const effective = node.children.filter((child) => countFlashcardFilterLeaves(child) > 0);
  if (effective.length === 0) return true;
  return node.logic === "or"
    ? effective.some((child) => matchesFlashcardFilter(card, child, now))
    : effective.every((child) => matchesFlashcardFilter(card, child, now));
}

/** Hojas útiles del árbol. */
export function flashcardFilterLeaves(
  node: FlashcardFilterNode
): Array<{ field: FlashcardFilterField; value: string }> {
  if (node.kind === "filter") return [{ field: node.field, value: node.value }];
  return node.children.flatMap(flashcardFilterLeaves);
}

export function countFlashcardFilterLeaves(node: FlashcardFilterNode): number {
  if (node.kind === "filter") return 1;
  return node.children.reduce((sum, child) => sum + countFlashcardFilterLeaves(child), 0);
}

let filterIdCounter = 0;

export function createFlashcardFilterId(): string {
  filterIdCounter += 1;
  return `cf-${Date.now().toString(36)}-${filterIdCounter.toString(36)}`;
}

export function emptyFlashcardFilterGroup(
  logic: FlashcardFilterLogic = "and"
): FlashcardFilterNode {
  return { kind: "group", id: createFlashcardFilterId(), logic, children: [] };
}

function normalizeNode(
  value: unknown,
  depth: number,
  budget: { nodes: number }
): FlashcardFilterNode | null {
  if (!value || typeof value !== "object" || budget.nodes >= FLASHCARD_FILTER_MAX_NODES) {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const id =
    typeof candidate.id === "string" && candidate.id.trim()
      ? candidate.id.trim().slice(0, 64)
      : createFlashcardFilterId();
  if (candidate.kind === "filter") {
    if (!FLASHCARD_FILTER_FIELDS.includes(candidate.field as FlashcardFilterField)) return null;
    if (typeof candidate.value !== "string") return null;
    const field = candidate.field as FlashcardFilterField;
    const allowed = FLASHCARD_FILTER_VALUES[field];
    if (!allowed.includes(candidate.value)) return null;
    budget.nodes += 1;
    return { kind: "filter", id, field, value: candidate.value };
  }
  if (candidate.kind === "group") {
    if (depth >= FLASHCARD_FILTER_MAX_DEPTH) return null;
    budget.nodes += 1;
    const children: FlashcardFilterNode[] = [];
    if (Array.isArray(candidate.children)) {
      for (const child of candidate.children) {
        const normalized = normalizeNode(child, depth + 1, budget);
        if (normalized) children.push(normalized);
      }
    }
    return { kind: "group", id, logic: candidate.logic === "or" ? "or" : "and", children };
  }
  return null;
}

/** Normaliza un árbol guardado; sin grupo raíz válido devuelve uno vacío. */
export function normalizeFlashcardFilterTree(value: unknown): FlashcardFilterNode {
  const normalized = normalizeNode(value, 0, { nodes: 0 });
  return normalized && normalized.kind === "group" ? normalized : emptyFlashcardFilterGroup();
}

/** Devuelve un árbol nuevo aplicando `updater` al nodo `id`. */
export function updateFlashcardFilterNode(
  node: FlashcardFilterNode,
  id: string,
  updater: (node: FlashcardFilterNode) => FlashcardFilterNode
): FlashcardFilterNode {
  if (node.id === id) return updater(node);
  if (node.kind === "group") {
    return {
      ...node,
      children: node.children.map((child) => updateFlashcardFilterNode(child, id, updater)),
    };
  }
  return node;
}

/** Añade un hijo al grupo `id` (si existe). */
export function appendToFlashcardFilterGroup(
  node: FlashcardFilterNode,
  id: string,
  child: FlashcardFilterNode
): FlashcardFilterNode {
  return updateFlashcardFilterNode(node, id, (target) =>
    target.kind === "group" ? { ...target, children: [...target.children, child] } : target
  );
}

/** Quita el nodo `id`; la raíz nunca se elimina. */
export function removeFlashcardFilterNode(
  node: FlashcardFilterNode,
  id: string
): FlashcardFilterNode {
  if (node.kind !== "group") return node;
  return {
    ...node,
    children: node.children
      .filter((child) => child.id !== id)
      .map((child) => removeFlashcardFilterNode(child, id)),
  };
}

/** Clave del árbol en el almacenamiento local. */
export const FLASHCARD_FILTER_STORAGE_KEY = "sinnotas-flashcard-filter-tree";

export interface FlashcardFilterStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Lee el árbol guardado; JSON corrupto o ausente cae a un grupo vacío. */
export function readFlashcardFilterTree(storage: FlashcardFilterStorage): FlashcardFilterNode {
  try {
    const raw = storage.getItem(FLASHCARD_FILTER_STORAGE_KEY);
    return normalizeFlashcardFilterTree(raw ? JSON.parse(raw) : null);
  } catch {
    return emptyFlashcardFilterGroup();
  }
}

/** Guarda el árbol; un almacenamiento lleno o bloqueado no rompe la sesión. */
export function persistFlashcardFilterTree(
  storage: FlashcardFilterStorage,
  tree: FlashcardFilterNode
): void {
  try {
    storage.setItem(FLASHCARD_FILTER_STORAGE_KEY, JSON.stringify(tree));
  } catch {
    // El filtro sigue activo en la sesión.
  }
}
