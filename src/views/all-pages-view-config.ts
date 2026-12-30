/**
 * Configuración persistida de la vista «Todas las páginas».
 *
 * Equivalente portable del `DatabaseYaml` de DB Folder: esquema de columnas,
 * anchos, visibilidad y orden multiple. Se guarda como JSON validado en una
 * sola clave; las claves históricas se migran una sola vez.
 */
import { isAllPagesSort, type AllPagesSort } from "./all-pages";
import {
  createFilterId,
  emptyFilterGroup,
  migrateLegacyFilters,
  normalizeAllPagesPropertyFilters,
  normalizeFilterTree,
  type AllPagesFilterNode,
} from "./all-pages-properties";

/**
 * Versión del payload persistido. La clave de localStorage conserva el sufijo
 * histórico `-v1` para no perder la configuración de las usuarias; la migración
 * de contenido se gobierna por este número (v1 → v2 añade `savedFilters` y
 * `filterIds` en las vistas).
 */
export const ALL_PAGES_VIEW_VERSION = 2;
export const ALL_PAGES_VIEW_STORAGE_KEY = "sinnotas-all-pages-view-v1";
const LEGACY_WIDTHS_KEY = "sinnotas-all-pages-widths";
const LEGACY_SORT_KEY = "sinnotas-all-pages-sort";

export const ALL_PAGES_COLUMN_IDS = [
  "title", "tags", "incoming", "outgoing", "updated", "actions",
] as const;
export type AllPagesBuiltinColumnId = (typeof ALL_PAGES_COLUMN_IDS)[number];
export type AllPagesColumnId = AllPagesBuiltinColumnId | `property:${string}`;
const PROPERTY_COLUMN_PREFIX = "property:";

export type AllPagesColumnType = "text" | "number" | "badge" | "date" | "actions";

export interface AllPagesColumnDef {
  id: AllPagesColumnId;
  label: string;
  type: AllPagesColumnType;
  sortable: boolean;
  defaultWidth: number;
  minWidth: number;
}

export const ALL_PAGES_COLUMNS: readonly AllPagesColumnDef[] = [
  { id: "title", label: "Título de Página", type: "text", sortable: true, defaultWidth: 300, minWidth: 48 },
  { id: "tags", label: "Etiquetas", type: "badge", sortable: false, defaultWidth: 120, minWidth: 48 },
  { id: "incoming", label: "Entrantes", type: "badge", sortable: false, defaultWidth: 150, minWidth: 48 },
  { id: "outgoing", label: "Salientes", type: "badge", sortable: false, defaultWidth: 150, minWidth: 48 },
  { id: "updated", label: "Última Actualización", type: "date", sortable: true, defaultWidth: 165, minWidth: 56 },
  { id: "actions", label: "Acciones", type: "actions", sortable: false, defaultWidth: 96, minWidth: 40 },
];

/** Mínimo de las columnas de propiedades YAML (el contenido se recorta). */
export const ALL_PAGES_PROPERTY_MIN_WIDTH = 48;
/** Mínimo del título al repartir el ancho disponible antes de cualquier arrastre. */
export const ALL_PAGES_TITLE_FIT_MIN = 48;

/**
 * Filtro guardado con nombre e independiente de cualquier vista: un grupo de
 * condiciones reutilizable que varias vistas pueden referenciar por `id`.
 */
export interface AllPagesSavedFilter {
  id: string;
  name: string;
  filter: AllPagesFilterNode;
}

export interface AllPagesSavedView {
  id: string;
  name: string;
  /** Condiciones propias de la vista (no referenciadas a filtros guardados). */
  filter: AllPagesFilterNode;
  /** Ids de `AllPagesSavedFilter` incluidos (se combinan con AND). */
  filterIds: string[];
}

const SAVED_VIEW_NAME_MAX = 80;
const SAVED_VIEWS_MAX = 50;
const SAVED_FILTERS_MAX = 50;

function normalizeName(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, SAVED_VIEW_NAME_MAX) : "";
}

function normalizeEntityId(value: unknown, used: Set<string>): string {
  let id =
    typeof value === "string" && value.trim()
      ? value.trim().slice(0, 64)
      : createFilterId();
  if (used.has(id)) id = createFilterId();
  used.add(id);
  return id;
}

function normalizeSavedFilters(value: unknown): AllPagesSavedFilter[] {
  if (!Array.isArray(value)) return [];
  const filters: AllPagesSavedFilter[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<AllPagesSavedFilter>;
    const name = normalizeName(candidate.name);
    if (!name) continue;
    const id = normalizeEntityId(candidate.id, ids);
    filters.push({ id, name, filter: normalizeFilterTree(candidate.filter) });
    if (filters.length >= SAVED_FILTERS_MAX) break;
  }
  return filters;
}

function normalizeSavedViews(value: unknown, knownFilterIds: Set<string>): AllPagesSavedView[] {
  if (!Array.isArray(value)) return [];
  const views: AllPagesSavedView[] = [];
  const ids = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<AllPagesSavedView>;
    const name = normalizeName(candidate.name);
    if (!name) continue;
    const id = normalizeEntityId(candidate.id, ids);
    const filterIds = Array.isArray(candidate.filterIds)
      ? [...new Set(
          candidate.filterIds.filter(
            (ref): ref is string => typeof ref === "string" && knownFilterIds.has(ref)
          )
        )]
      : [];
    views.push({
      id,
      name,
      filter: normalizeFilterTree(candidate.filter),
      filterIds,
    });
    if (views.length >= SAVED_VIEWS_MAX) break;
  }
  return views;
}

export interface AllPagesViewConfig {
  version: number;
  columnOrder: AllPagesColumnId[];
  hidden: AllPagesColumnId[];
  widths: Record<string, number>;
  /** El usuario ya ajustó anchos: a partir de ahí se respetan los guardados. */
  widthsCustomized: boolean;
  sort: AllPagesSort[];
  propertyColumns: string[];
  /** Tipo de cada columna de propiedad: texto libre o checklist sí/no. */
  propertyTypes: Record<string, AllPagesPropertyType>;
  /** Árbol de filtros aplicado (filtro temporal o snapshot de una vista). */
  filterTree: AllPagesFilterNode;
  /** Filtros guardados reutilizables, independientes de las vistas. */
  savedFilters: AllPagesSavedFilter[];
  /** Vistas de filtros guardadas con nombre. */
  savedViews: AllPagesSavedView[];
  activeViewId: string | null;
}

/** Una propiedad de la tabla se edita como texto o como casilla. */
export type AllPagesPropertyType = "text" | "checklist";

export function allPagesPropertyColumnId(key: string): AllPagesColumnId {
  return `${PROPERTY_COLUMN_PREFIX}${key}` as AllPagesColumnId;
}

export function allPagesPropertyKeyFromColumnId(id: AllPagesColumnId): string | null {
  return id.startsWith(PROPERTY_COLUMN_PREFIX)
    ? id.slice(PROPERTY_COLUMN_PREFIX.length)
    : null;
}

export function setAllPagesColumnVisibility(
  config: AllPagesViewConfig,
  id: AllPagesColumnId,
  visible: boolean
): boolean {
  const currentlyHidden = config.hidden.includes(id);
  if (currentlyHidden === !visible) return false;
  config.hidden = visible
    ? config.hidden.filter((column) => column !== id)
    : [...config.hidden, id];
  return true;
}

/** Mueve una columna a la posición de otra dentro del orden completo. */
export function reorderAllPagesColumns(
  config: AllPagesViewConfig,
  fromId: AllPagesColumnId,
  toId: AllPagesColumnId
): boolean {
  const from = config.columnOrder.indexOf(fromId);
  const to = config.columnOrder.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return false;
  const order = [...config.columnOrder];
  order.splice(from, 1);
  order.splice(to, 0, fromId);
  config.columnOrder = order;
  return true;
}

export function reorderAllPagesPropertyColumns(
  config: AllPagesViewConfig,
  fromKey: string,
  toKey: string
): boolean {
  const fromIndex = config.propertyColumns.indexOf(fromKey);
  const toIndex = config.propertyColumns.indexOf(toKey);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return false;

  const propertyColumns = [...config.propertyColumns];
  propertyColumns.splice(fromIndex, 1);
  propertyColumns.splice(toIndex, 0, fromKey);
  config.propertyColumns = propertyColumns;

  const fixedColumns = config.columnOrder.filter(
    (id) => allPagesPropertyKeyFromColumnId(id) === null
  );
  const updatedIndex = fixedColumns.indexOf("updated");
  config.columnOrder = updatedIndex < 0
    ? [...fixedColumns, ...propertyColumns.map(allPagesPropertyColumnId)]
    : [
      ...fixedColumns.slice(0, updatedIndex),
      ...propertyColumns.map(allPagesPropertyColumnId),
      ...fixedColumns.slice(updatedIndex),
    ];
  return true;
}

function isBuiltinColumnId(value: unknown): value is AllPagesBuiltinColumnId {
  return typeof value === "string" &&
    (ALL_PAGES_COLUMN_IDS as readonly string[]).includes(value);
}

function isPropertyColumnId(value: unknown): value is AllPagesColumnId {
  return typeof value === "string" &&
    value.startsWith(PROPERTY_COLUMN_PREFIX) &&
    value.length > PROPERTY_COLUMN_PREFIX.length;
}

function isColumnId(value: unknown): value is AllPagesColumnId {
  return isBuiltinColumnId(value) || isPropertyColumnId(value);
}

function normalizePropertyColumnKeys(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.flatMap((item) => {
    if (typeof item !== "string") return [];
    const key = item.trim();
    return key && !/[\r\n]/.test(key) ? [key] : [];
  }))];
}

export function defaultAllPagesViewConfig(): AllPagesViewConfig {
  const widths: Record<string, number> = {};
  ALL_PAGES_COLUMNS.forEach((column) => { widths[column.id] = column.defaultWidth; });
  return {
    version: ALL_PAGES_VIEW_VERSION,
    columnOrder: [...ALL_PAGES_COLUMN_IDS],
    hidden: [],
    widths,
    widthsCustomized: false,
    sort: ["updated-desc"],
    propertyColumns: [],
    propertyTypes: {},
    filterTree: emptyFilterGroup(),
    savedFilters: [],
    savedViews: [],
    activeViewId: null,
  };
}

/** Normaliza cualquier JSON corrupto o parcial sin tirar la vista. */
export function normalizeAllPagesViewConfig(raw: unknown): AllPagesViewConfig {
  const config = defaultAllPagesViewConfig();
  if (!raw || typeof raw !== "object") return config;
  const candidate = raw as Partial<AllPagesViewConfig>;
  // Se acepta la versión 1 (migración en caliente: se completan los campos
  // nuevos con sus valores por defecto) y la versión actual. Cualquier otra
  // versión (o un payload sin versión) se descarta para no interpretar datos
  // de un formato futuro o corrupto.
  if (candidate.version !== 1 && candidate.version !== ALL_PAGES_VIEW_VERSION) {
    return config;
  }
  config.propertyColumns = normalizePropertyColumnKeys(candidate.propertyColumns);
  config.propertyTypes = {};
  if (candidate.propertyTypes && typeof candidate.propertyTypes === "object") {
    for (const [key, value] of Object.entries(
      candidate.propertyTypes as Record<string, unknown>
    )) {
      if (!config.propertyColumns.includes(key)) continue;
      if (value === "text" || value === "checklist") config.propertyTypes[key] = value;
    }
  }

  if (Array.isArray(candidate.columnOrder)) {
    const allowedIds = new Set([
      ...ALL_PAGES_COLUMN_IDS,
      ...config.propertyColumns.map(allPagesPropertyColumnId),
    ]);
    const order = candidate.columnOrder.filter(
      (id): id is AllPagesColumnId => isColumnId(id) && allowedIds.has(id)
    );
    const unique = Array.from(new Set(order));
    // Las columnas integradas nuevas entran antes de Acciones, no al final.
    ALL_PAGES_COLUMN_IDS.forEach((id) => {
      if (unique.includes(id)) return;
      const actionsIndex = unique.indexOf("actions");
      if (id !== "actions" && actionsIndex >= 0) unique.splice(actionsIndex, 0, id);
      else unique.push(id);
    });
    config.propertyColumns.forEach((key) => {
      const id = allPagesPropertyColumnId(key);
      if (!unique.includes(id)) unique.push(id);
    });
    config.columnOrder = unique;
  }

  if (Array.isArray(candidate.hidden)) {
    config.hidden = Array.from(new Set(candidate.hidden.filter((id): id is AllPagesColumnId =>
      isBuiltinColumnId(id) || (
        isPropertyColumnId(id) &&
        config.propertyColumns.includes(allPagesPropertyKeyFromColumnId(id) || "")
      )
    )));
  }

  if (candidate.widths && typeof candidate.widths === "object") {
    for (const [key, value] of Object.entries(candidate.widths as Record<string, unknown>)) {
      const isValidConfiguredColumn = isBuiltinColumnId(key) ||
        (isPropertyColumnId(key) &&
          config.propertyColumns.includes(allPagesPropertyKeyFromColumnId(key) || ""));
      if (!isValidConfiguredColumn || typeof value !== "number" || !Number.isFinite(value)) continue;
      const minWidth = isBuiltinColumnId(key)
        ? ALL_PAGES_COLUMNS.find((item) => item.id === key)?.minWidth ?? ALL_PAGES_PROPERTY_MIN_WIDTH
        : ALL_PAGES_PROPERTY_MIN_WIDTH;
      config.widths[key] = Math.max(minWidth, Math.min(1200, Math.round(value)));
    }
  }
  // 180 px era el ancho fijo antiguo de las propiedades: sin él, la columna
  // arranca ajustada a su contenido (fit-content) y el usuario decide luego.
  for (const key of config.propertyColumns) {
    const id = allPagesPropertyColumnId(key);
    if (config.widths[id] === 180) delete config.widths[id];
  }

  if (Array.isArray(candidate.sort)) {
    const sorts = candidate.sort.filter(isAllPagesSort);
    if (sorts.length > 0) config.sort = Array.from(new Set(sorts));
  }

  config.widthsCustomized = candidate.widthsCustomized === true;
  const legacy = raw as Record<string, unknown>;
  config.filterTree =
    legacy.filterTree !== undefined
      ? normalizeFilterTree(legacy.filterTree)
      : migrateLegacyFilters(
          normalizeAllPagesPropertyFilters(legacy.propertyFilters),
          legacy.propertyFilterLogic === "or" ? "or" : "and"
        );
  config.savedFilters = normalizeSavedFilters(legacy.savedFilters);
  const knownFilterIds = new Set(config.savedFilters.map((filter) => filter.id));
  config.savedViews = normalizeSavedViews(legacy.savedViews, knownFilterIds);
  config.activeViewId =
    typeof legacy.activeViewId === "string" &&
    config.savedViews.some((view) => view.id === legacy.activeViewId)
      ? legacy.activeViewId
      : null;

  return config;
}

/** Lee la configuración; la primera vez migra anchos y orden antiguos. */
export function readAllPagesViewConfig(): AllPagesViewConfig {
  try {
    const raw = localStorage.getItem(ALL_PAGES_VIEW_STORAGE_KEY);
    if (raw) return normalizeAllPagesViewConfig(JSON.parse(raw));
  } catch {
    // localStorage corrupto: se sigue con los defaults.
  }

  const config = defaultAllPagesViewConfig();
  try {
    const widthsRaw = localStorage.getItem(LEGACY_WIDTHS_KEY);
    if (widthsRaw) {
      const widths: unknown = JSON.parse(widthsRaw);
      if (widths && typeof widths === "object") {
        for (const [key, value] of Object.entries(widths as Record<string, unknown>)) {
          if (!isColumnId(key) || typeof value !== "number" || !Number.isFinite(value)) continue;
          const column = ALL_PAGES_COLUMNS.find((item) => item.id === key)!;
          config.widths[key] = Math.max(column.minWidth, Math.min(1200, Math.round(value)));
        }
      }
    }
    const sortRaw = localStorage.getItem(LEGACY_SORT_KEY);
    if (isAllPagesSort(sortRaw)) config.sort = [sortRaw];
  } catch {
    // Migración tolerante: cualquier fallo deja los defaults.
  }
  persistAllPagesViewConfig(config);
  return config;
}

export function persistAllPagesViewConfig(config: AllPagesViewConfig): void {
  try {
    localStorage.setItem(ALL_PAGES_VIEW_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // La tabla sigue funcionando durante la sesión.
  }
}
