/**
 * Biblioteca de filtros y vistas guardadas de «Páginas»: operaciones puras
 * sobre el modelo v2.
 *
 * Separa tres conceptos que la interfaz presenta de forma distinta:
 * - Filtro temporal: árbol aplicado a la lista actual, sin nombre propio.
 * - Filtro guardado (`AllPagesSavedFilter`): grupo de condiciones nombrado y
 *   reutilizable, independiente de cualquier vista.
 * - Vista (`AllPagesSavedView`): condiciones propias (`filter`) más referencias
 *   (`filterIds`) a filtros guardados; al evaluar se combinan con AND.
 *
 * Aquí no hay localStorage ni DOM (patrón de `flashcard-filters.ts`): la
 * persistencia vive en `all-pages-view-config.ts` y el cableado/UI en
 * `all-pages-view.ts` / `all-pages-properties-ui.ts`.
 */
import {
  countFilterLeaves,
  createFilterId,
  emptyFilterGroup,
  normalizeFilterTree,
  type AllPagesFilterNode,
} from "./all-pages-properties";
import type {
  AllPagesSavedFilter,
  AllPagesSavedView,
} from "./all-pages-view-config";

const ENTITY_NAME_MAX = 80;

function normalizeName(name: string): string {
  return name.trim().slice(0, ENTITY_NAME_MAX);
}

function cloneTree(tree: AllPagesFilterNode): AllPagesFilterNode {
  // Los árboles de filtros son JSON plano (sin funciones ni clases).
  return normalizeFilterTree(JSON.parse(JSON.stringify(tree)) as unknown);
}

/** Crea un filtro guardado con nombre a partir de un árbol (se normaliza). */
export function createSavedFilter(
  name: string,
  filter: AllPagesFilterNode
): AllPagesSavedFilter {
  return { id: createFilterId(), name: normalizeName(name), filter: cloneTree(filter) };
}

/** Crea una vista con sus condiciones propias y las referencias indicadas. */
export function createSavedView(
  name: string,
  ownFilter: AllPagesFilterNode,
  filterIds: readonly string[] = []
): AllPagesSavedView {
  return {
    id: createFilterId(),
    name: normalizeName(name),
    filter: cloneTree(ownFilter),
    filterIds: [...new Set(filterIds)],
  };
}

/** Renombra una entidad nombrada (filtro o vista) sin tocar el resto. */
export function renameSavedEntity<T extends { name: string }>(entity: T, name: string): T {
  return { ...entity, name: normalizeName(name) };
}

/** Reemplaza el árbol de un filtro guardado. */
export function updateSavedFilterTree(
  filter: AllPagesSavedFilter,
  tree: AllPagesFilterNode
): AllPagesSavedFilter {
  return { ...filter, filter: cloneTree(tree) };
}

/** Reemplaza las condiciones propias y/o las referencias de una vista. */
export function updateSavedView(
  view: AllPagesSavedView,
  changes: Partial<Pick<AllPagesSavedView, "name" | "filter" | "filterIds">>
): AllPagesSavedView {
  return {
    ...view,
    ...(changes.name !== undefined ? { name: normalizeName(changes.name) } : {}),
    ...(changes.filter !== undefined ? { filter: cloneTree(changes.filter) } : {}),
    ...(changes.filterIds !== undefined
      ? { filterIds: [...new Set(changes.filterIds)] }
      : {}),
  };
}

/** Duplica un filtro guardado con id nuevo (el nombre se ajusta en la UI). */
export function duplicateSavedFilter(
  filter: AllPagesSavedFilter,
  name: string = filter.name
): AllPagesSavedFilter {
  return { ...filter, id: createFilterId(), name: normalizeName(name), filter: cloneTree(filter.filter) };
}

/** Duplica una vista con id nuevo y, opcionalmente, otro nombre. */
export function duplicateSavedView(
  view: AllPagesSavedView,
  name: string = view.name
): AllPagesSavedView {
  return {
    ...view,
    id: createFilterId(),
    name: normalizeName(name),
    filter: cloneTree(view.filter),
    filterIds: [...view.filterIds],
  };
}

/**
 * Mueve una entidad un puesto hacia arriba (`direction = -1`) o hacia abajo
 * (`+1`) en una lista. Devuelve la misma referencia si el movimiento no aplica.
 */
export function moveEntity<T extends { id: string }>(
  items: readonly T[],
  id: string,
  direction: -1 | 1
): T[] {
  const index = items.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

/**
 * Borra un filtro guardado y lo desvincula de todas las vistas que lo
 * referenciaban. Las vistas y el resto de filtros se conservan.
 */
export function removeSavedFilterCascade(
  filters: readonly AllPagesSavedFilter[],
  views: readonly AllPagesSavedView[],
  filterId: string
): { filters: AllPagesSavedFilter[]; views: AllPagesSavedView[] } {
  return {
    filters: filters.filter((filter) => filter.id !== filterId),
    views: views.map((view) =>
      view.filterIds.includes(filterId)
        ? { ...view, filterIds: view.filterIds.filter((ref) => ref !== filterId) }
        : view
    ),
  };
}

/**
 * Árbol efectivo de una vista: sus condiciones propias y los filtros
 * referenciados se combinan con AND. Las referencias que ya no existen se
 * ignoran; un grupo propio vacío no añade restricción ni nodos redundantes.
 */
export function resolveViewFilterTree(
  view: Pick<AllPagesSavedView, "filter" | "filterIds">,
  savedFilters: readonly AllPagesSavedFilter[]
): AllPagesFilterNode {
  const own = normalizeFilterTree(view.filter);
  const referenced = view.filterIds
    .map((ref) => savedFilters.find((filter) => filter.id === ref))
    .filter((filter): filter is AllPagesSavedFilter => Boolean(filter))
    .map((filter) => normalizeFilterTree(filter.filter));

  const children: AllPagesFilterNode[] = [];
  if (countFilterLeaves(own) > 0) children.push(own);
  children.push(...referenced);

  if (children.length === 0) return emptyFilterGroup();
  if (children.length === 1) return children[0];
  return { kind: "group", id: createFilterId(), logic: "and", children };
}

/**
 * «Solo para esta vista»: desvincula un filtro referenciado y copia su árbol
 * como grupo hijo de las condiciones propias de la vista. A partir de ahí la
 * vista ya no se ve afectada por ediciones al filtro compartido.
 */
export function detachFilterReference(
  view: AllPagesSavedView,
  filterId: string,
  savedFilters: readonly AllPagesSavedFilter[]
): AllPagesSavedView {
  const referenced = savedFilters.find((filter) => filter.id === filterId);
  const filterIds = view.filterIds.filter((ref) => ref !== filterId);
  if (!referenced) return { ...view, filterIds };

  const own = normalizeFilterTree(view.filter);
  const subtree = normalizeFilterTree(referenced.filter);
  const filter: AllPagesFilterNode =
    own.kind === "group"
      ? { ...own, children: [...own.children, subtree] }
      : {
          kind: "group",
          id: createFilterId(),
          logic: "and",
          children: [own, subtree],
        };
  return { ...view, filterIds, filter };
}

/** Comparación estable de dos árboles (ignora diferencias de formato). */
export function isSameFilterTree(
  left: AllPagesFilterNode,
  right: AllPagesFilterNode
): boolean {
  return JSON.stringify(normalizeFilterTree(left)) === JSON.stringify(normalizeFilterTree(right));
}

function sameIdSet(left: readonly string[], right: readonly string[]): boolean {
  if (left.length !== right.length) return false;
  const a = new Set(left);
  return right.every((id) => a.has(id));
}

/**
 * Borrador editable del panel de filtros. `activeViewId === null` representa un
 * filtro temporal (no hay entidad vista que actualizar al guardar).
 */
export interface FilterPanelDraft {
  activeViewId: string | null;
  name: string;
  ownTree: AllPagesFilterNode;
  filterIds: string[];
}

export function draftFromView(view: AllPagesSavedView): FilterPanelDraft {
  return {
    activeViewId: view.id,
    name: view.name,
    ownTree: normalizeFilterTree(view.filter),
    filterIds: [...view.filterIds],
  };
}

export function draftFromTemporary(tree: AllPagesFilterNode): FilterPanelDraft {
  return {
    activeViewId: null,
    name: "",
    ownTree: normalizeFilterTree(tree),
    filterIds: [],
  };
}

/** Árbol con el que se filtra la tabla mientras el borrador está activo. */
export function draftEffectiveTree(
  draft: FilterPanelDraft,
  savedFilters: readonly AllPagesSavedFilter[]
): AllPagesFilterNode {
  return resolveViewFilterTree(
    { filter: draft.ownTree, filterIds: draft.filterIds },
    savedFilters
  );
}

/** Convierte el borrador en una vista persistible (con id existente o nuevo). */
export function draftToSavedView(draft: FilterPanelDraft, id?: string): AllPagesSavedView {
  return {
    id: id ?? draft.activeViewId ?? createFilterId(),
    name: normalizeName(draft.name),
    filter: normalizeFilterTree(draft.ownTree),
    filterIds: [...new Set(draft.filterIds)],
  };
}

/** ¿El borrador difiere de la vista guardada (nombre, referencias o árbol)? */
export function draftDiffersFromView(
  draft: FilterPanelDraft,
  view: AllPagesSavedView
): boolean {
  return (
    draft.name !== view.name ||
    !sameIdSet(draft.filterIds, view.filterIds) ||
    !isSameFilterTree(draft.ownTree, view.filter)
  );
}
