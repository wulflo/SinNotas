import type { PageData } from "../types";
import { fold } from "../store/content-search";
import { pagePropertyValue } from "./all-pages-properties";

/**
 * Claves de ordenación de la vista "Todas las páginas". Se guardan como
 * `clave-dirección` para que el valor pueda venir directamente del `<select>`.
 *
 * Además de las columnas integradas (`updated`, `title`), las propiedades
 * creadas son ordenables alfabéticamente con clave `property:<clave>`.
 */
export type AllPagesSortKey = "updated" | "title" | `property:${string}`;
export type AllPagesSortDirection = "asc" | "desc";
export type AllPagesSort = `${AllPagesSortKey}-${AllPagesSortDirection}`;

/** Prefijo de las claves de propiedad creada dentro de `AllPagesSortKey`. */
export const ALL_PAGES_PROPERTY_SORT_PREFIX = "property:";

export const ALL_PAGES_SORT_VALUES: readonly AllPagesSort[] = [
  "updated-desc",
  "updated-asc",
  "title-asc",
  "title-desc",
];

/** `clave-dirección`: la clave puede contener `-`, la dirección es el sufijo. */
const SORT_PATTERN = /^(.*)-(asc|desc)$/;
const PROPERTY_SORT_PATTERN = /^property:(.+)-(asc|desc)$/;

export function isAllPagesSort(value: unknown): value is AllPagesSort {
  if (typeof value !== "string") return false;
  if ((ALL_PAGES_SORT_VALUES as readonly string[]).includes(value)) return true;
  // Propiedad creada: `property:<clave>-asc` / `property:<clave>-desc`.
  const match = PROPERTY_SORT_PATTERN.exec(value);
  return match !== null && match[1].trim() !== "";
}

export function parseAllPagesSort(value: unknown): {
  key: AllPagesSortKey;
  direction: AllPagesSortDirection;
} {
  const sort = isAllPagesSort(value) ? value : "updated-desc";
  const match = SORT_PATTERN.exec(sort);
  if (!match) return { key: "updated", direction: "desc" };
  return {
    key: match[1] as AllPagesSortKey,
    direction: match[2] as AllPagesSortDirection,
  };
}

/** Clave de propiedad creada si el orden es alfabético por propiedad. */
export function propertyKeyFromSortKey(key: AllPagesSortKey): string | null {
  return key.startsWith(ALL_PAGES_PROPERTY_SORT_PREFIX)
    ? key.slice(ALL_PAGES_PROPERTY_SORT_PREFIX.length)
    : null;
}

/** Título visible de la página (los diarios muestran su fecha formateada). */
export type AllPagesTitleResolver = (page: PageData) => string;

/**
 * Ciclo de ordenación al pulsar una cabecera: la misma columna alterna
 * asc/desc; una columna nueva empieza en ascendente. Así el clic es
 * predecible y no depende del `<select>`.
 */
export function nextAllPagesSort(
  current: AllPagesSort,
  key: AllPagesSortKey
): AllPagesSort {
  const { key: currentKey, direction } = parseAllPagesSort(current);
  const nextDirection: AllPagesSortDirection =
    currentKey === key && direction === "asc" ? "desc" : "asc";
  return `${key}-${nextDirection}` as AllPagesSort;
}

/**
 * Ciclo de una columna de propiedad creada: apagado → alfabético A→Z →
 * alfabético Z→A → apagado. `null` significa «desactivar el orden»; el
 * llamador vuelve al orden por defecto. Así la opción se habilita o
 * desactiva pulsando la propiedad padre.
 */
export function nextPropertySort(
  current: AllPagesSort,
  key: AllPagesSortKey
): AllPagesSort | null {
  const { key: currentKey, direction } = parseAllPagesSort(current);
  if (currentKey !== key) return `${key}-asc` as AllPagesSort;
  if (direction === "asc") return `${key}-desc` as AllPagesSort;
  return null;
}

/**
 * Formatea una marca Unix en ms con el idioma activo. `—` cuando no hay dato
 * (nunca se inventa una fecha: antes se mostraba "Reciente" para todo).
 */
export function formatPageDate(
  ms: number | null | undefined,
  locale?: string
): string {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return "—";
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ms));
  } catch {
    return "—";
  }
}

/**
 * Filtra por título visible. El plegado ignora mayúsculas y acentos, así que
 * "pagina" encuentra "Página". Cada palabra de la consulta debe aparecer en el
 * título visible, el título interno o la ruta (útil para diarios). El orden de
 * las palabras no importa: "algebra pagina" también encuentra la nota.
 */
export function filterAllPages(
  pages: readonly PageData[],
  query: string,
  displayTitle: AllPagesTitleResolver
): PageData[] {
  const tokens = fold(query.trim()).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...pages];
  return pages.filter((page) => {
    const searchable = `${displayTitle(page)}\u0000${page.title}\u0000${page.path}`;
    const haystack = fold(searchable);
    return tokens.every((token) => haystack.includes(token));
  });
}

/** Convierte las fechas ISO-like del vault (`YYYY-MM-DD HH:mm`) en ms. */
function timestampOf(value: string | undefined): number | null {
  if (!value) return null;
  const withTimeSeparator = value.includes("T") ? value : value.replace(" ", "T");
  const parsed = Date.parse(withTimeSeparator);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Fecha de última modificación en ms. Prefiere la marca que envía Rust
 * (`updatedAtMs`, con resolución de milisegundos) y cae al string ISO del modo
 * web/demo. Devuelve `null` cuando no hay dato.
 */
export function pageUpdatedMs(page: PageData): number | null {
  if (typeof page.updatedAtMs === "number" && Number.isFinite(page.updatedAtMs)) {
    return page.updatedAtMs;
  }
  return timestampOf(page.updatedAt);
}

/**
 * Fecha de creación en ms. Prefiere `createdAtMs` del backend; si falta usa el
 * resolutor inyectado (que conoce los diarios y la caché de `read_note_created_times`).
 */
export function pageCreatedMs(
  page: PageData,
  createdAtOf: (page: PageData) => number | null
): number | null {
  if (typeof page.createdAtMs === "number" && Number.isFinite(page.createdAtMs)) {
    return page.createdAtMs;
  }
  return createdAtOf(page);
}

/** Compara dos valores donde `null` significa "dato desconocido" y va al final. */
function compareOptionalNumbers(
  left: number | null,
  right: number | null,
  direction: AllPagesSortDirection
): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return direction === "asc" ? left - right : right - left;
}

/**
 * Ordena una copia de la lista. Las páginas fijadas siguen agrupadas arriba
 * (comportamiento previo de la vista) y dentro de cada grupo se aplica la
 * clave elegida. Las fechas desconocidas quedan al final en ambos sentidos.
 */
function compareAllPages(
  left: PageData,
  right: PageData,
  sort: AllPagesSort,
  displayTitle: AllPagesTitleResolver,
  collator: Intl.Collator
): number {
  const { key, direction } = parseAllPagesSort(sort);
  if (key === "title") {
    const result = collator.compare(displayTitle(left), displayTitle(right));
    return direction === "desc" ? -result : result;
  }
  const propertyKey = propertyKeyFromSortKey(key);
  if (propertyKey !== null) {
    return compareOptionalStrings(
      pagePropertyValue(left, propertyKey),
      pagePropertyValue(right, propertyKey),
      direction,
      collator
    );
  }
  return compareOptionalNumbers(pageUpdatedMs(left), pageUpdatedMs(right), direction);
}

/**
 * Orden alfabético de valores de propiedad. Lo vacío o desconocido va al
 * final en ambos sentidos (igual que las fechas desconocidas).
 */
function compareOptionalStrings(
  left: string | undefined,
  right: string | undefined,
  direction: AllPagesSortDirection,
  collator: Intl.Collator
): number {
  const leftValue = left?.trim() ?? "";
  const rightValue = right?.trim() ?? "";
  if (leftValue === "" && rightValue === "") return 0;
  if (leftValue === "") return 1;
  if (rightValue === "") return -1;
  const result = collator.compare(leftValue, rightValue);
  return direction === "asc" ? result : -result;
}

/** Orden por prioridades: el primer criterio que diferencia gana. */
export function sortAllPagesMulti(
  pages: readonly PageData[],
  sorts: readonly AllPagesSort[],
  displayTitle: AllPagesTitleResolver,
  _createdAtOf: (page: PageData) => number | null
): PageData[] {
  const keys = sorts.length > 0 ? sorts : (["updated-desc"] as const);
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

  return [...pages].sort((left, right) => {
    if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
    for (const sort of keys) {
      const result = compareAllPages(left, right, sort, displayTitle, collator);
      if (result !== 0) return result;
    }
    // Desempate estable: nombre y luego id, sin importar la dirección.
    return (
      collator.compare(displayTitle(left), displayTitle(right)) ||
      left.id.localeCompare(right.id)
    );
  });
}

export function sortAllPages(
  pages: readonly PageData[],
  sort: AllPagesSort,
  displayTitle: AllPagesTitleResolver,
  createdAtOf: (page: PageData) => number | null
): PageData[] {
  return sortAllPagesMulti(pages, [sort], displayTitle, createdAtOf);
}
