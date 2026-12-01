/**
 * Configuración persistida de la vista «Todas las páginas».
 *
 * Equivalente portable del `DatabaseYaml` de DB Folder: esquema de columnas,
 * anchos, visibilidad y orden multiple. Se guarda como JSON validado en una
 * sola clave; las claves históricas se migran una sola vez.
 */
import { isAllPagesSort, type AllPagesSort } from "./all-pages";

export const ALL_PAGES_VIEW_VERSION = 1;
export const ALL_PAGES_VIEW_STORAGE_KEY = "sinnotas-all-pages-view-v1";
const LEGACY_WIDTHS_KEY = "sinnotas-all-pages-widths";
const LEGACY_SORT_KEY = "sinnotas-all-pages-sort";

export const ALL_PAGES_COLUMN_IDS = [
  "title", "blocks", "kind", "created", "updated", "actions",
] as const;
export type AllPagesColumnId = (typeof ALL_PAGES_COLUMN_IDS)[number];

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
  { id: "title", label: "Título de Página", type: "text", sortable: true, defaultWidth: 300, minWidth: 80 },
  { id: "blocks", label: "Bloques", type: "number", sortable: false, defaultWidth: 96, minWidth: 64 },
  { id: "kind", label: "Tipo", type: "badge", sortable: false, defaultWidth: 110, minWidth: 100 },
  { id: "created", label: "Creación", type: "date", sortable: true, defaultWidth: 165, minWidth: 110 },
  { id: "updated", label: "Última Actualización", type: "date", sortable: true, defaultWidth: 165, minWidth: 110 },
  { id: "actions", label: "Acciones", type: "actions", sortable: false, defaultWidth: 96, minWidth: 50 },
];

/** En el modo adaptativo el título conserva un mínimo más generoso. */
export const ALL_PAGES_TITLE_FIT_MIN = 160;

export const ALL_PAGES_QUICK_FILTER_IDS = [
  "journals", "pinned", "created-7d", "updated-7d", "with-blocks",
] as const;
export type AllPagesQuickFilterId = (typeof ALL_PAGES_QUICK_FILTER_IDS)[number];

export interface AllPagesViewConfig {
  version: number;
  columnOrder: AllPagesColumnId[];
  hidden: AllPagesColumnId[];
  widths: Record<AllPagesColumnId, number>;
  sort: AllPagesSort[];
  quickFilters: AllPagesQuickFilterId[];
}

function isColumnId(value: unknown): value is AllPagesColumnId {
  return typeof value === "string" && (ALL_PAGES_COLUMN_IDS as readonly string[]).includes(value);
}

export function defaultAllPagesViewConfig(): AllPagesViewConfig {
  const widths = {} as Record<AllPagesColumnId, number>;
  ALL_PAGES_COLUMNS.forEach((column) => { widths[column.id] = column.defaultWidth; });
  return {
    version: ALL_PAGES_VIEW_VERSION,
    columnOrder: [...ALL_PAGES_COLUMN_IDS],
    hidden: [],
    widths,
    sort: ["updated-desc"],
    quickFilters: [],
  };
}

/** Normaliza cualquier JSON corrupto o parcial sin tirar la vista. */
export function normalizeAllPagesViewConfig(raw: unknown): AllPagesViewConfig {
  const config = defaultAllPagesViewConfig();
  if (!raw || typeof raw !== "object") return config;
  const candidate = raw as Partial<AllPagesViewConfig>;
  if (candidate.version !== ALL_PAGES_VIEW_VERSION) return config;

  if (Array.isArray(candidate.columnOrder)) {
    const order = candidate.columnOrder.filter(isColumnId);
    const unique = Array.from(new Set(order));
    ALL_PAGES_COLUMN_IDS.forEach((id) => { if (!unique.includes(id)) unique.push(id); });
    config.columnOrder = unique;
  }

  if (Array.isArray(candidate.hidden)) {
    config.hidden = Array.from(new Set(candidate.hidden.filter(isColumnId)));
  }

  if (candidate.widths && typeof candidate.widths === "object") {
    for (const [key, value] of Object.entries(candidate.widths as Record<string, unknown>)) {
      if (!isColumnId(key) || typeof value !== "number" || !Number.isFinite(value)) continue;
      const column = ALL_PAGES_COLUMNS.find((item) => item.id === key)!;
      config.widths[key] = Math.max(column.minWidth, Math.min(1200, Math.round(value)));
    }
  }

  if (Array.isArray(candidate.sort)) {
    const sorts = candidate.sort.filter(isAllPagesSort);
    if (sorts.length > 0) config.sort = Array.from(new Set(sorts));
  }

  if (Array.isArray(candidate.quickFilters)) {
    config.quickFilters = Array.from(new Set(candidate.quickFilters.filter((id) =>
      typeof id === "string" && (ALL_PAGES_QUICK_FILTER_IDS as readonly string[]).includes(id)
    ))) as AllPagesQuickFilterId[];
  }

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
