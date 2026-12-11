/**
 * Modelo del editor gráfico de ecuaciones.
 *
 * Es un árbol de huecos (slots) independiente del DOM: una plantilla LaTeX con
 * `#1..#n` genera n huecos y cada hueco contiene más símbolos o plantillas. La
 * UI solo llama a estas funciones puras y pinta `serializeEquation()`.
 */
import { templateSlotCount } from "./equation-catalog";

export type EquationMode = "inline" | "block";

export interface EquationSlot {
  id: string;
  items: EquationItem[];
}

export type EquationItem =
  | { kind: "symbol"; id: string; latex: string }
  | { kind: "template"; id: string; template: string; slots: EquationSlot[] };

export interface EquationState {
  root: EquationSlot;
  activeSlotId: string;
  /** Ids de ítems seleccionados (rango dentro de un mismo hueco). */
  selection?: string[];
}

export interface EquationHistory {
  past: EquationState[];
  present: EquationState;
  future: EquationState[];
}

/** Límite de deshacer del editor (igual que otros editores modales del repo). */
export const EQUATION_HISTORY_LIMIT = 60;

let equationIdCounter = 0;

function nextId(prefix: string): string {
  equationIdCounter += 1;
  return `${prefix}-${equationIdCounter}`;
}

function createSlot(): EquationSlot {
  return { id: nextId("slot"), items: [] };
}

/** Constructor de hueco para el parser de LaTeX (misma identidad que la UI). */
export function createEquationSlot(): EquationSlot {
  return createSlot();
}

export function equationSymbol(latex: string): EquationItem {
  return { kind: "symbol", id: nextId("sym"), latex };
}

export function equationTemplateItem(
  template: string,
  slots: EquationSlot[]
): EquationItem {
  return { kind: "template", id: nextId("tpl"), template, slots };
}

/**
 * Copia profunda del estado: el historial guarda instantáneas y las
 * operaciones no deben mutar estados anteriores.
 */
function cloneState(state: EquationState): EquationState {
  return JSON.parse(JSON.stringify(state)) as EquationState;
}

/** Estado inicial; un LaTeX existente entra como texto en el hueco raíz. */
export function createEquationState(initialLatex = ""): EquationState {
  const root = createSlot();
  const trimmed = initialLatex.trim();
  if (trimmed) {
    root.items.push({ kind: "symbol", id: nextId("sym"), latex: trimmed });
  }
  return { root, activeSlotId: root.id };
}

/** Huecos en orden de lectura (profundidad primero). */
export function equationSlots(state: EquationState): EquationSlot[] {
  const slots: EquationSlot[] = [];
  const walk = (slot: EquationSlot): void => {
    slots.push(slot);
    for (const item of slot.items) {
      if (item.kind === "template") item.slots.forEach(walk);
    }
  };
  walk(state.root);
  return slots;
}

export function activeEquationSlot(state: EquationState): EquationSlot {
  return (
    equationSlots(state).find((slot) => slot.id === state.activeSlotId) ?? state.root
  );
}

export function insertEquationSymbol(state: EquationState, latex: string): EquationState {
  const next = cloneState(state);
  activeEquationSlot(next).items.push({ kind: "symbol", id: nextId("sym"), latex });
  return next;
}

/** Inserta una plantilla en el hueco activo y activa su primer hueco. */
export function insertEquationTemplate(
  state: EquationState,
  template: string
): EquationState {
  const next = cloneState(state);
  const slot = activeEquationSlot(next);
  const count = Math.max(1, templateSlotCount(template));
  const item: EquationItem = {
    kind: "template",
    id: nextId("tpl"),
    template,
    slots: Array.from({ length: count }, createSlot),
  };
  slot.items.push(item);
  return { ...next, activeSlotId: item.kind === "template" ? item.slots[0].id : slot.id };
}

/** Mueve el hueco activo al siguiente/anterior (cicla). */
export function moveEquationSlot(state: EquationState, delta: 1 | -1): EquationState {
  const slots = equationSlots(state);
  const index = slots.findIndex((slot) => slot.id === state.activeSlotId);
  if (index < 0) return { ...state, activeSlotId: slots[0].id };
  const next = (index + delta + slots.length) % slots.length;
  return { ...state, activeSlotId: slots[next].id };
}

/** Borra hacia atrás: el último ítem del hueco o, si está vacío, su plantilla. */
export function deleteBackwardEquation(state: EquationState): EquationState {
  const next = cloneState(state);
  const slots = equationSlots(next);
  const slot = activeEquationSlot(next);
  if (slot.items.length > 0) {
    slot.items.pop();
    return next;
  }
  if (slot.id === next.root.id) return next;

  const index = slots.findIndex((candidate) => candidate.id === slot.id);
  const previous = slots[Math.max(0, index - 1)];
  const removeFrom = (container: EquationSlot): boolean => {
    for (let itemIndex = container.items.length - 1; itemIndex >= 0; itemIndex -= 1) {
      const item = container.items[itemIndex];
      if (item.kind !== "template") continue;
      if (item.slots.some((child) => child.id === slot.id)) {
        container.items.splice(itemIndex, 1);
        return true;
      }
      if (item.slots.some((child) => removeFrom(child))) return true;
    }
    return false;
  };
  removeFrom(next.root);
  return { ...next, activeSlotId: previous.id };
}

export function clearEquation(): EquationState {
  return createEquationState();
}

/**
 * Envuelve el contenido del hueco activo en una plantilla nueva.
 * El primer hueco de la plantilla recibe lo que había.
 */
export function wrapActiveEquationSlot(
  state: EquationState,
  template: string
): EquationState {
  const next = cloneState(state);
  const slot = activeEquationSlot(next);
  const previous = slot.items;
  const count = Math.max(1, templateSlotCount(template));
  const slots = Array.from({ length: count }, createSlot);
  slots[0].items.push(...previous);
  slot.items = [
    { kind: "template", id: nextId("tpl"), template, slots },
  ];
  return { ...next, activeSlotId: slots[0].id };
}

function findItemSlot(
  slot: EquationSlot,
  itemId: string
): { slot: EquationSlot; index: number } | null {
  for (let index = 0; index < slot.items.length; index += 1) {
    const item = slot.items[index];
    if (item.id === itemId) return { slot, index };
    if (item.kind === "template") {
      for (const child of item.slots) {
        const found = findItemSlot(child, itemId);
        if (found) return found;
      }
    }
  }
  return null;
}

/**
 * Selecciona/deselecciona un ítem del lienzo. Con `extend` (Shift) marca el
 * rango entre el último seleccionado y el pulsado dentro del mismo hueco.
 */
export function toggleEquationItemSelection(
  state: EquationState,
  itemId: string,
  extend = false
): EquationState {
  const next = cloneState(state);
  const found = findItemSlot(next.root, itemId);
  if (!found) return next;
  const current = next.selection ?? [];
  if (!extend || current.length === 0) {
    const single = current.length === 1 && current[0] === itemId;
    next.selection = single ? undefined : [itemId];
    next.activeSlotId = found.slot.id;
    return next;
  }
  const anchor = findItemSlot(next.root, current[current.length - 1]);
  if (!anchor || anchor.slot.id !== found.slot.id) {
    next.selection = [itemId];
    next.activeSlotId = found.slot.id;
    return next;
  }
  const from = Math.min(anchor.index, found.index);
  const to = Math.max(anchor.index, found.index);
  next.selection = found.slot.items.slice(from, to + 1).map((item) => item.id);
  next.activeSlotId = found.slot.id;
  return next;
}

/**
 * Envuelve la selección actual en una plantilla (su primer hueco la recibe).
 * Sin selección, envuelve todo el contenido del hueco activo.
 */
export function wrapEquationSelection(state: EquationState, template: string): EquationState {
  const selected = state.selection ?? [];
  if (selected.length === 0) return wrapActiveEquationSlot(state, template);
  const next = cloneState(state);
  const first = findItemSlot(next.root, selected[0]);
  if (!first) return next;
  const indices = selected
    .map((id) => findItemSlot(next.root, id))
    .filter((entry): entry is { slot: EquationSlot; index: number } =>
      !!entry && entry.slot.id === first.slot.id)
    .map((entry) => entry.index)
    .sort((left, right) => left - right);
  if (indices.length === 0) return next;
  const from = indices[0];
  const to = indices[indices.length - 1];
  const taken = first.slot.items.slice(from, to + 1);
  const count = Math.max(1, templateSlotCount(template));
  const slots = Array.from({ length: count }, createSlot);
  slots[0].items.push(...taken);
  first.slot.items.splice(from, to - from + 1, {
    kind: "template",
    id: nextId("tpl"),
    template,
    slots,
  });
  next.selection = undefined;
  next.activeSlotId = slots[0].id;
  return next;
}

function serializeSlot(
  slot: EquationSlot,
  forPreview: boolean,
  activeSlotId: string,
  isRoot = false,
  selected: ReadonlySet<string> = new Set()
): string {
  const inner = slot.items
    .map((item) => serializeItem(item, forPreview, activeSlotId, selected))
    .join("");
  const body = inner || "\\square";
  if (!forPreview) return body;
  // Todos los huecos son clicables; el activo se marca además con `active` y
  // la raíz con `root` (se pinta como cursor al final, no como caja).
  const attributes = [
    `eqslot=${slot.id}`,
    slot.id === activeSlotId ? "active=true" : "",
    isRoot ? "root=true" : "",
  ].filter(Boolean).join(", ");
  return `\\htmlData{${attributes}}{${body}}`;
}

function serializeItem(
  item: EquationItem,
  forPreview: boolean,
  activeSlotId: string,
  selected: ReadonlySet<string>
): string {
  const body = (() => {
    if (item.kind === "symbol") return item.latex;
    let out = item.template;
    item.slots.forEach((slot, index) => {
      out = out.split(`#${index + 1}`).join(serializeSlot(slot, forPreview, activeSlotId, false, selected));
    });
    return out;
  })();
  if (!forPreview) return body;
  // Cada ítem es clicable para seleccionarlo y envolverlo en una plantilla.
  const attributes = [
    `eqitem=${item.id}`,
    selected.has(item.id) ? "selected=true" : "",
  ].filter(Boolean).join(", ");
  return `\\htmlData{${attributes}}{${body}}`;
}

/**
 * LaTeX del modelo. En preview envuelve el hueco activo en `\htmlData` para
 * poder resaltarlo y hacerlo clicable; los huecos vacíos son `\square`.
 */
export function serializeEquation(
  state: EquationState,
  options: { forPreview?: boolean } = {}
): string {
  if (state.root.items.length === 0) return "";
  const selected = new Set(state.selection ?? []);
  return serializeSlot(state.root, options.forPreview === true, state.activeSlotId, true, selected);
}

/* ---------------- Historial ---------------- */

export function createEquationHistory(state: EquationState): EquationHistory {
  return { past: [], present: state, future: [] };
}

export function commitEquation(history: EquationHistory, next: EquationState): EquationHistory {
  return {
    past: [...history.past, history.present].slice(-EQUATION_HISTORY_LIMIT),
    present: next,
    future: [],
  };
}

export function undoEquation(history: EquationHistory): EquationHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, EQUATION_HISTORY_LIMIT),
  };
}

export function redoEquation(history: EquationHistory): EquationHistory {
  const [next, ...rest] = history.future;
  if (!next) return history;
  return {
    past: [...history.past, history.present].slice(-EQUATION_HISTORY_LIMIT),
    present: next,
    future: rest,
  };
}
