import { parseDocument } from "yaml";
import type { PageData } from "../types";

export const ALL_PAGES_PROPERTY_FILTER_OPERATORS = [
  "equals",
  "not-equals",
  "contains",
  "not-contains",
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

function normalizePropertyValue(raw: string): string {
  const parts = raw.split(/\r?\n/).flatMap((line) => {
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
  return parts.join(" ").trim();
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

export function pagePropertyValue(page: PageData, key: string): string | undefined {
  let activeKey: string | null = null;
  let activeValue = "";
  let result: string | undefined;

  const finishProperty = (): void => {
    if (activeKey === key) result = normalizePropertyValue(activeValue);
  };

  (page.frontmatter || []).forEach((line) => {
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
  return result;
}

export function matchesAllPagesPropertyFilters(
  page: PageData,
  filters: readonly AllPagesPropertyFilter[],
  logic: AllPagesPropertyFilterLogic
): boolean {
  if (filters.length === 0) return true;
  const matches = (filter: AllPagesPropertyFilter): boolean => {
    const actual = pagePropertyValue(page, filter.key);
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
