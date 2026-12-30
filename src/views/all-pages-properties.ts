import { parseDocument } from "yaml";
import type { PageData } from "../types";
import { pageTags } from "./page-links";

export const ALL_PAGES_PROPERTY_FILTER_OPERATORS = [
  "equals",
  "not-equals",
  "contains",
  "not-contains",
  "matches",
  "is-empty",
  "is-not-empty",
] as const;

export type AllPagesPropertyFilterOperator =
  (typeof ALL_PAGES_PROPERTY_FILTER_OPERATORS)[number];
export type AllPagesPropertyFilterLogic = "and" | "or";

export interface AllPagesPropertyFilter {
  key: string;
  operator: AllPagesPropertyFilterOperator;
  value: string;
}

function isFilterOperator(value: unknown): value is AllPagesPropertyFilterOperator {
  return typeof value === "string" &&
    (ALL_PAGES_PROPERTY_FILTER_OPERATORS as readonly string[]).includes(value);
}

function topLevelProperty(line: string): { key: string; value: string } | null {
  const match = line.match(/^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^ \t#][^:]*):(?:[ \t]*(.*))?$/);
  if (!match || match[2]?.startsWith(":")) return null;
  const rawKey = match[1].trim();
  if (!rawKey) return null;
  let key = rawKey;
  if (rawKey.startsWith('"') && rawKey.endsWith('"')) {
    try {
      key = JSON.parse(rawKey) as string;
    } catch {
      key = rawKey.slice(1, -1);
    }
  } else if (rawKey.startsWith("'") && rawKey.endsWith("'")) {
    key = rawKey.slice(1, -1).replace(/''/g, "'");
  }
  return { key, value: match[2] ?? "" };
}

function withoutYamlComment(value: string): string {
  let quote: "'" | '"' | null = null;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote === '"' && character === "\\") {
      index += 1;
      continue;
    }
    if (quote === "'" && character === "'" && value[index + 1] === "'") {
      index += 1;
      continue;
    }
    if (quote && character === quote) {
      quote = null;
      continue;
    }
    if (!quote && (character === "'" || character === '"')) {
      quote = character;
      continue;
    }
    if (!quote && character === "#" && (index === 0 || /\s/.test(value[index - 1]))) {
      return value.slice(0, index);
    }
  }
  return value;
}

function unquoteYamlScalar(value: string): string {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function splitFlowSequence(value: string): string[] {
  const values: string[] = [];
  let quote: "'" | '"' | null = null;
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (quote === '"' && character === "\\") {
      index += 1;
      continue;
    }
    if (quote === "'" && character === "'" && value[index + 1] === "'") {
      index += 1;
      continue;
    }
    if (quote && character === quote) {
      quote = null;
    } else if (!quote && (character === "'" || character === '"')) {
      quote = character;
    } else if (!quote && character === ",") {
      values.push(value.slice(start, index));
      start = index + 1;
    }
  }
  values.push(value.slice(start));
  return values;
}

function propertyValueParts(raw: string): string[] {
  return raw.split(/\r?\n/).flatMap((line) => {
    let value = line.trim();
    if (!value) return [];
    if (value.startsWith("- ")) value = value.slice(2).trim();
    value = withoutYamlComment(value).trim();
    if (value === "|" || value === ">" || value === "null" || value === "~") return [];
    if (value.startsWith("[") && value.endsWith("]")) {
      return splitFlowSequence(value.slice(1, -1))
        .map(unquoteYamlScalar)
        .filter(Boolean);
    }
    return [unquoteYamlScalar(value)].filter(Boolean);
  });
}

function normalizePropertyValue(raw: string): string {
  return propertyValueParts(raw).join(" ").trim();
}

/**
 * Variante que conserva cada elemento de lista y cada línea continuada en una
 * línea distinta (unida con `\n`), para que las regex con saltos o anclas
 * `^`/`$` por línea funcionen sobre propiedades multilínea.
 */
function normalizePropertyLines(raw: string): string {
  return propertyValueParts(raw).join("\n").trim();
}

/** Claves YAML de una sola nota. La usa el índice incremental de propiedades. */
export function propertyKeysOfPage(page: PageData): string[] {
  const keys = new Set<string>();
  (page.frontmatter || []).forEach((line) => {
    const property = topLevelProperty(line);
    if (property) keys.add(property.key);
  });
  return [...keys];
}

export function allPagesPropertyKeys(pages: readonly PageData[]): string[] {
  const keys = new Set<string>();
  pages.forEach((page) => {
    propertyKeysOfPage(page).forEach((key) => keys.add(key));
  });
  return [...keys].sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
  );
}

interface CachedPropertyValue {
  /** Valor aplanado en una sola línea (equals/contains). */
  flat: string;
  /** Elementos de lista y líneas continuadas separados por saltos (regex). */
  lines: string;
}

/** Caché por bloque de frontmatter: con miles de notas evita reparsear en cada
 * filtro/render. La clave es el array de líneas, que se reemplaza al guardar. */
const propertyValueCache = new WeakMap<
  readonly string[],
  Map<string, CachedPropertyValue | undefined>
>();

function readPageProperty(
  page: PageData,
  key: string
): CachedPropertyValue | undefined {
  const frontmatter = page.frontmatter || [];
  let byKey = propertyValueCache.get(frontmatter);
  if (!byKey) {
    byKey = new Map();
    propertyValueCache.set(frontmatter, byKey);
  }
  if (byKey.has(key)) return byKey.get(key);

  let activeKey: string | null = null;
  let activeValue = "";
  let result: CachedPropertyValue | undefined;

  const finishProperty = (): void => {
    if (activeKey === key) {
      result = {
        flat: normalizePropertyValue(activeValue),
        lines: normalizePropertyLines(activeValue),
      };
    }
  };

  frontmatter.forEach((line) => {
    const property = topLevelProperty(line);
    if (property) {
      finishProperty();
      activeKey = property.key;
      activeValue = property.value;
      return;
    }
    if (activeKey === key && /^\s+/.test(line)) {
      activeValue += `\n${line}`;
    }
  });
  finishProperty();
  byKey.set(key, result);
  return result;
}

export function pagePropertyValue(page: PageData, key: string): string | undefined {
  return readPageProperty(page, key)?.flat;
}

/** Valor de una propiedad YAML conservando saltos entre elementos/líneas. */
export function pagePropertyValueLines(page: PageData, key: string): string | undefined {
  return readPageProperty(page, key)?.lines;
}

/**
 * Propiedades inmutables de una nota que también se pueden filtrar (no son
 * YAML editable). El prefijo `$` las distingue de cualquier propiedad real.
 */
export const BUILTIN_FILTER_PROPERTIES = [
  { key: "$title", label: "Título" },
  { key: "$path", label: "Ruta" },
  { key: "$updated", label: "Actualización" },
  { key: "$created", label: "Creación" },
  { key: "$tags", label: "Etiquetas" },
] as const;

export function builtinFilterPropertyLabel(key: string): string | null {
  return BUILTIN_FILTER_PROPERTIES.find((property) => property.key === key)?.label ?? null;
}

/** Valor de una hoja de filtro: propiedad YAML o inmutable de la nota. */
export function filterPropertyValue(page: PageData, key: string): string | undefined {
  switch (key) {
    case "$title":
      return page.title;
    case "$path":
      return page.path;
    case "$updated":
      return page.updatedAtMs ? new Date(page.updatedAtMs).toISOString() : page.updatedAt;
    case "$created":
      return page.createdAtMs ? new Date(page.createdAtMs).toISOString() : undefined;
    case "$tags":
      return pageTags(page).join(", ");
    default:
      return pagePropertyValue(page, key);
  }
}

/** Código de error de un patrón regex de filtro, estable para la UI/i18n. */
export type FilterRegexErrorCode = "too-long" | "invalid";

export type CompiledFilterRegex =
  | { ok: true; regex: RegExp }
  | { ok: false; code: FilterRegexErrorCode; error?: string };

/**
 * Compila el patrón regex escrito por el usuario.
 *
 * - Normaliza a NFC para que los acentos NFD de bóvedas sincronizadas
 *   (macOS/Linux) casen con patrones NFC.
 * - `u` habilita clases Unicode (`\p{L}`); `m` hace que `^`/`$` funcionen por
 *   línea en propiedades multilínea.
 * - Si el motor (p. ej. un WebKitGTK/JavaScriptCore antiguo sin lookbehind)
 *   rechaza la sintaxis o algún escape en modo `u`, se reintenta con semántica
 *   legacy `im` para no romper patrones históricos; solo si ambos fallan se
 *   devuelve un error que la UI muestra junto al campo.
 */
export function compileFilterRegex(pattern: string): CompiledFilterRegex {
  if (pattern.length > ALL_PAGES_REGEX_MAX_PATTERN_LENGTH) {
    return { ok: false, code: "too-long" };
  }
  const source = pattern.normalize("NFC");
  try {
    return { ok: true, regex: new RegExp(source, "ium") };
  } catch {
    try {
      return { ok: true, regex: new RegExp(source, "im") };
    } catch (error) {
      return {
        ok: false,
        code: "invalid",
        error: error instanceof Error ? error.message : undefined,
      };
    }
  }
}

/**
 * Textos contra los que se evalúa la regex de una propiedad.
 *
 * Las propiedades YAML de lista/multilínea se evalúan tanto en su forma
 * aplanada con espacios (patrones históricos) como conservando los saltos de
 * línea (anclas por línea). En `$path` se prueba además la variante con
 * separador de Windows, porque el modelo guarda `/` pero el usuario puede
 * escribir `\\`.
 */
function regexHaystacksForFilter(
  page: PageData,
  key: string,
  flatValue: string | undefined
): string[] {
  if (flatValue === undefined) return [];
  if (key === "$path") {
    const windowsPath = flatValue.replace(/\//g, "\\");
    return windowsPath === flatValue ? [flatValue] : [flatValue, windowsPath];
  }
  if (key.startsWith("$")) return [flatValue];
  const linesValue = pagePropertyValueLines(page, key);
  if (linesValue === undefined || linesValue === flatValue) return [flatValue];
  return [flatValue, linesValue];
}

export function matchesAllPagesPropertyFilters(
  page: PageData,
  filters: readonly AllPagesPropertyFilter[],
  logic: AllPagesPropertyFilterLogic
): boolean {
  if (filters.length === 0) return true;
  const matches = (filter: AllPagesPropertyFilter): boolean => {
    const actual = filterPropertyValue(page, filter.key);
    const expected = filter.value.trim().toLocaleLowerCase();
    const normalized = actual?.toLocaleLowerCase() ?? "";
    switch (filter.operator) {
      case "equals":
        return actual !== undefined && normalized === expected;
      case "not-equals":
        return actual !== undefined && normalized !== expected;
      case "contains":
        return actual !== undefined && normalized.includes(expected);
      case "not-contains":
        return actual === undefined || !normalized.includes(expected);
      case "matches": {
        const haystacks = regexHaystacksForFilter(page, filter.key, actual);
        if (haystacks.length === 0) return false;
        const compiled = compileFilterRegex(filter.value);
        // Un patrón inválido no rompe la tabla: se trata como «sin coincidencias».
        // La UI usa `filterTreeRegexErrors` para mostrar el error en el campo.
        if (!compiled.ok) return false;
        // El texto evaluado se acota para reducir backtracking catastrófico.
        return haystacks.some((text) =>
          compiled.regex.test(
            text.normalize("NFC").slice(0, ALL_PAGES_REGEX_MAX_TEXT_LENGTH)
          )
        );
      }
      case "is-empty":
        return actual === undefined || actual.trim() === "";
      case "is-not-empty":
        return actual !== undefined && actual.trim() !== "";
    }
  };
  return logic === "or" ? filters.some(matches) : filters.every(matches);
}

export function applyAllPagesPropertyFilters(
  pages: readonly PageData[],
  filters: readonly AllPagesPropertyFilter[],
  logic: AllPagesPropertyFilterLogic
): PageData[] {
  if (filters.length === 0) return [...pages];
  return pages.filter((page) => matchesAllPagesPropertyFilters(page, filters, logic));
}

export function editableAllPagesYaml(frontmatter: readonly string[] | undefined): string {
  return (frontmatter || [])
    .filter((line) => !/^\s*pinned(?:-at)?\s*:/i.test(line))
    .join("\n");
}

export function updateAllPagesYamlProperty(
  frontmatter: readonly string[] | undefined,
  key: string,
  value: string
): string[] {
  const normalizedKey = key.trim();
  if (!normalizedKey || /[\r\n]/.test(normalizedKey)) {
    throw new Error("El nombre de la propiedad no es válido.");
  }
  const source = editableAllPagesYaml(frontmatter);
  const hasYamlContent = source.split(/\r?\n/).some((line) =>
    line.trim() !== "" && !line.trimStart().startsWith("#")
  );
  const document = parseDocument(
    hasYamlContent
      ? source
      : `__sinnotas_empty_yaml__: null${source ? `\n${source}` : ""}`,
    { uniqueKeys: true }
  );
  if (document.errors.length > 0) {
    throw new Error("El YAML existente no es válido.");
  }
  if (hasYamlContent) {
    const root: unknown = document.toJS();
    if (!root || typeof root !== "object" || Array.isArray(root)) {
      throw new Error("Las propiedades deben ser un objeto YAML.");
    }
  } else {
    document.delete("__sinnotas_empty_yaml__");
  }

  if (value.trim()) document.set(normalizedKey, value);
  else document.delete(normalizedKey);

  // Un frontmatter antiguo en estilo de flujo (`{ clave: valor }`) se
  // reserializaría igual y el lector de propiedades (línea a línea) no lo
  // entendería: la raíz siempre se escribe como bloque.
  const contents = document.contents;
  if (contents && typeof contents === "object" && "flow" in contents) {
    (contents as { flow?: boolean }).flow = false;
  }

  const serialized = document.toString().replace(/\n+$/, "");
  return serialized ? serialized.split("\n") : [];
}

/**
 * Valida un bloque YAML completo (el editable de una nota) y lo devuelve como
 * líneas. Lanza con el mensaje del parser si no es un objeto YAML válido.
 */
export function normalizeAllPagesYaml(raw: string): string[] {
  const source = raw.replace(/\r\n/g, "\n").trim();
  if (!source) return [];
  const document = parseDocument(source, { uniqueKeys: true });
  if (document.errors.length > 0) {
    throw new Error(document.errors[0].message);
  }
  const root: unknown = document.toJS();
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    throw new Error("Las propiedades deben ser un objeto YAML.");
  }
  return source.split("\n");
}

/** Lógica booleana de un grupo de filtros. */
export type AllPagesFilterLogic = "and" | "or";

/** Árbol de filtros: hojas de propiedad y grupos anidados AND/OR. */
export type AllPagesFilterNode =
  | {
      kind: "filter";
      id: string;
      key: string;
      operator: AllPagesPropertyFilterOperator;
      value: string;
    }
  | { kind: "group"; id: string; logic: AllPagesFilterLogic; children: AllPagesFilterNode[] };

/** Topes defensivos del árbol guardado (un YAML manipulado no lo infla). */
export const ALL_PAGES_FILTER_MAX_DEPTH = 4;
export const ALL_PAGES_FILTER_MAX_NODES = 100;
export const ALL_PAGES_REGEX_MAX_PATTERN_LENGTH = 200;
export const ALL_PAGES_REGEX_MAX_TEXT_LENGTH = 1000;

let filterIdCounter = 0;

/** id estable y único para hojas y grupos dentro de una sesión. */
export function createFilterId(): string {
  filterIdCounter += 1;
  return `f-${Date.now().toString(36)}-${filterIdCounter.toString(36)}`;
}

export function emptyFilterGroup(logic: AllPagesFilterLogic = "and"): AllPagesFilterNode {
  return { kind: "group", id: createFilterId(), logic, children: [] };
}

function normalizeFilterNode(
  value: unknown,
  depth: number,
  budget: { nodes: number }
): AllPagesFilterNode | null {
  if (!value || typeof value !== "object" || budget.nodes >= ALL_PAGES_FILTER_MAX_NODES) {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  const id =
    typeof candidate.id === "string" && candidate.id.trim()
      ? candidate.id.trim().slice(0, 64)
      : createFilterId();
  if (candidate.kind === "filter") {
    // Una clave vacía es un borrador recién añadido: se conserva para poder
    // editarlo, pero no cuenta ni restringe (ver `matchesFilterTree`).
    if (candidate.key !== undefined && typeof candidate.key !== "string") return null;
    if (typeof candidate.operator !== "string" || !isFilterOperator(candidate.operator)) {
      return null;
    }
    budget.nodes += 1;
    return {
      kind: "filter",
      id,
      key: typeof candidate.key === "string" ? candidate.key.trim() : "",
      operator: candidate.operator,
      value: typeof candidate.value === "string" ? candidate.value : "",
    };
  }
  if (candidate.kind === "group") {
    if (depth >= ALL_PAGES_FILTER_MAX_DEPTH) return null;
    budget.nodes += 1;
    const children: AllPagesFilterNode[] = [];
    if (Array.isArray(candidate.children)) {
      for (const child of candidate.children) {
        const normalized = normalizeFilterNode(child, depth + 1, budget);
        if (normalized) children.push(normalized);
      }
    }
    return {
      kind: "group",
      id,
      logic: candidate.logic === "or" ? "or" : "and",
      children,
    };
  }
  return null;
}

/** Normaliza un árbol guardado; sin grupo raíz válido devuelve uno vacío. */
export function normalizeFilterTree(value: unknown): AllPagesFilterNode {
  const normalized = normalizeFilterNode(value, 0, { nodes: 0 });
  return normalized && normalized.kind === "group" ? normalized : emptyFilterGroup();
}

/** Migra el formato plano anterior (`propertyFilters` + una sola lógica). */
export function migrateLegacyFilters(
  filters: readonly AllPagesPropertyFilter[],
  logic: AllPagesFilterLogic
): AllPagesFilterNode {
  const root = emptyFilterGroup(logic);
  if (root.kind !== "group") return root;
  const seen = new Set<string>();
  for (const filter of normalizeAllPagesPropertyFilters(filters)) {
    const signature = `${filter.key}\u0000${filter.operator}\u0000${filter.value}`;
    if (seen.has(signature)) continue;
    seen.add(signature);
    root.children.push({ kind: "filter", id: createFilterId(), ...filter });
  }
  return root;
}

/** ¿La nota cumple el árbol? Un grupo vacío no restringe nada. */
export function matchesFilterTree(page: PageData, node: AllPagesFilterNode): boolean {
  if (node.kind === "filter") {
    // Un borrador sin clave no restringe.
    if (!node.key) return true;
    return matchesAllPagesPropertyFilters(
      page,
      [{ key: node.key, operator: node.operator, value: node.value }],
      "and"
    );
  }
  if (node.children.length === 0) return true;
  // Los borradores sin clave no participan: en OR no deben hacerlo todo true.
  const effective = node.children.filter((child) => countFilterLeaves(child) > 0);
  if (effective.length === 0) return true;
  return node.logic === "or"
    ? effective.some((child) => matchesFilterTree(page, child))
    : effective.every((child) => matchesFilterTree(page, child));
}

/** Hojas útiles del árbol (las claves vacías son borradores). */
export function filterTreeLeaves(node: AllPagesFilterNode): AllPagesPropertyFilter[] {
  if (node.kind === "filter") {
    return node.key ? [{ key: node.key, operator: node.operator, value: node.value }] : [];
  }
  return node.children.flatMap((child) => filterTreeLeaves(child));
}

export function countFilterLeaves(node: AllPagesFilterNode): number {
  if (node.kind === "filter") return node.key ? 1 : 0;
  return node.children.reduce((sum, child) => sum + countFilterLeaves(child), 0);
}

/**
 * Errores de compilación regex indexados por id de hoja, para que la UI los
 * muestre junto al campo de valor. Las hojas sin valor no se validan (una
 * regex vacía casa todo, igual que antes).
 */
export function filterTreeRegexErrors(
  root: AllPagesFilterNode
): Record<string, FilterRegexErrorCode> {
  const errors: Record<string, FilterRegexErrorCode> = {};
  const walk = (node: AllPagesFilterNode): void => {
    if (node.kind === "filter") {
      if (node.operator === "matches" && node.value.trim() !== "") {
        const compiled = compileFilterRegex(node.value);
        if (!compiled.ok) errors[node.id] = compiled.code;
      }
      return;
    }
    node.children.forEach(walk);
  };
  walk(root);
  return errors;
}

/**
 * Aplica `updater` al nodo con `id`. Si devuelve `null`, el nodo se elimina
 * (salvo la raíz, que se conserva). Devuelve un árbol nuevo.
 */
export function updateFilterTree(
  root: AllPagesFilterNode,
  id: string,
  updater: (node: AllPagesFilterNode) => AllPagesFilterNode | null
): AllPagesFilterNode {
  if (root.id === id) return updater(root) ?? root;
  if (root.kind !== "group") return root;
  const children: AllPagesFilterNode[] = [];
  for (const child of root.children) {
    if (child.id === id) {
      const next = updater(child);
      if (next) children.push(next);
      continue;
    }
    children.push(updateFilterTree(child, id, updater));
  }
  return { ...root, children };
}

/** Añade una hoja o un grupo como hijo del grupo indicado. */
export function appendToFilterGroup(
  root: AllPagesFilterNode,
  groupId: string,
  child: AllPagesFilterNode
): AllPagesFilterNode {
  return updateFilterTree(root, groupId, (node) =>
    node.kind === "group" ? { ...node, children: [...node.children, child] } : node
  );
}

export function removeFilterNode(root: AllPagesFilterNode, id: string): AllPagesFilterNode {
  return updateFilterTree(root, id, () => null);
}

/** Quita borradores (hojas sin clave) y grupos que quedan vacíos. */
export function pruneFilterDrafts(node: AllPagesFilterNode): AllPagesFilterNode {
  if (node.kind === "filter") return node;
  const children: AllPagesFilterNode[] = [];
  for (const child of node.children) {
    if (child.kind === "filter") {
      if (child.key) children.push(child);
      continue;
    }
    const pruned = pruneFilterDrafts(child);
    if (pruned.kind === "group" && pruned.children.length > 0) children.push(pruned);
  }
  return { ...node, children };
}

export function normalizeAllPagesPropertyFilters(value: unknown): AllPagesPropertyFilter[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const candidate = item as Partial<AllPagesPropertyFilter>;
    if (
      typeof candidate.key !== "string" ||
      !candidate.key.trim() ||
      !isFilterOperator(candidate.operator) ||
      typeof candidate.value !== "string"
    ) {
      return [];
    }
    return [{
      key: candidate.key.trim(),
      operator: candidate.operator,
      value: candidate.value,
    }];
  });
}

/**
 * Propiedades que debe llevar una nota nueva para conservar el filtro activo.
 *
 * Solo los filtros positivos aportan valor (`equals`/`contains`): los negativos
 * (`not-equals`, `not-contains`) y los de vacío se cumplen no escribiendo nada.
 * Si hay varias condiciones sobre la misma clave, gana la primera.
 */
export function propertiesForNewPageFromFilters(
  filters: readonly AllPagesPropertyFilter[]
): Array<{ key: string; value: string }> {
  const byKey = new Map<string, string>();
  for (const filter of filters) {
    if (filter.operator !== "equals" && filter.operator !== "contains") continue;
    const key = filter.key.trim();
    const value = filter.value.trim();
    if (!key || !value || byKey.has(key)) continue;
    byKey.set(key, value);
  }
  return [...byKey].map(([key, value]) => ({ key, value }));
}
