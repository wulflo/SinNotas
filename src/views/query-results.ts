import { getAllBlocksFlat } from "../editor/tree-engine";
import { splitBlockProperties } from "../editor/flashcard-markers";
import { pagePropertyValue } from "./all-pages-properties";
import type { PageData } from "../types";

export interface QueryResult {
  title: string;
  snippet?: string;
}

export function splitTaskPrefix(content: string): { prefix: string; text: string } {
  const match = content.match(/^(TODO|LATER|DOING|NOW|DONE)\s+/i);
  return match
    ? { prefix: match[0], text: content.slice(match[0].length) }
    : { prefix: "", text: content };
}

export function getVisibleBlockContent(content: string): string {
  return splitTaskPrefix(splitBlockProperties(content).text).text;
}

export type QueryDescription =
  | { kind: "empty" }
  | { kind: "title"; text: string }
  | { kind: "link"; text: string }
  | { kind: "tag"; text: string }
  | { kind: "property"; key: string; value?: string };

/** Resume la sintaxis de una query para mostrarla de forma legible. */
export function describeQuery(queryText: string): QueryDescription {
  const text = queryText
    .trim()
    .replace(/^query\s*/i, "")
    .replace(/^search\s*/i, "")
    .trim();
  if (!text) return { kind: "empty" };
  if (/^prop:/i.test(text)) {
    const rest = text.slice(5);
    const equals = rest.indexOf("=");
    return equals === -1
      ? { kind: "property", key: rest.trim() }
      : {
          kind: "property",
          key: rest.slice(0, equals).trim(),
          value: rest.slice(equals + 1).trim(),
        };
  }
  if (/^link:/i.test(text)) return { kind: "link", text: text.slice(5).trim() };
  if (/^tag:/i.test(text)) return { kind: "tag", text: text.slice(4).trim() };
  return { kind: "title", text };
}

/**
 * Resuelve un bloque `{{query ...}}` con un límite explícito de resultados.
 * Antes se aplanaban todos los bloques de todas las notas y se hacía
 * `results.find()` por coincidencia; con bóvedas grandes eso era O(N) por
 * render de cada bloque query (y O(N²) en el caso degenerado).
 */
export function runQuery(
  pages: readonly PageData[],
  queryText: string,
  limit = 10
): QueryResult[] {
  const results: QueryResult[] = [];
  const seen = new Set<string>();

  // Devuelve true cuando se alcanza el límite para poder cortar los bucles.
  const add = (title: string, snippet?: string): boolean => {
    if (results.length >= limit || seen.has(title)) return results.length >= limit;
    seen.add(title);
    results.push(snippet === undefined ? { title } : { title, snippet });
    return results.length >= limit;
  };

  const searchTerm = queryText
    .toLowerCase()
    .replace(/^query\s*/i, "")
    .replace(/^search\s*/i, "")
    .trim();

  // Sin término no se vuelca la bóveda entera: el bloque muestra una guía con
  // opciones gráficas. Un `{{query search}}` recién insertado cuenta como vacío.
  if (!searchTerm) return results;

  if (searchTerm.startsWith("tag:")) {
    const tag = searchTerm.slice(4).trim();
    for (const page of pages) {
      for (const block of getAllBlocksFlat(page.blocks)) {
        const content = getVisibleBlockContent(block.content);
        const lower = content.toLowerCase();
        if (lower.includes(`#${tag}`) || lower.includes(`tag:${tag}`)) {
          if (add(page.title, content.slice(0, 100))) return results;
          break; // una sola tarjeta por nota, como antes
        }
      }
    }
    return results;
  }

  // Filtro por propiedad YAML: `prop:clave=valor` o `prop:clave` (no vacía).
  // Sirve también para las propiedades checklist (`prop:revisado=yes`).
  const propertyMatch = searchTerm.match(/^prop:([^\s=]+)(?:=(.*))?$/i);
  if (propertyMatch) {
    const key = propertyMatch[1];
    const expected = (propertyMatch[2] || "").trim().toLowerCase();
    for (const page of pages) {
      const value = (pagePropertyValue(page, key) || "").trim().toLowerCase();
      const matches = expected ? value === expected : value !== "";
      if (matches && add(page.title)) return results;
    }
    return results;
  }

  if (searchTerm.startsWith("link:")) {    const linkTitle = searchTerm.slice(5).trim().toLowerCase();
    for (const page of pages) {
      for (const block of getAllBlocksFlat(page.blocks)) {
        if (getVisibleBlockContent(block.content).toLowerCase().includes(`[[${linkTitle}`)) {
          if (add(page.title)) return results;
          break;
        }
      }
    }
    return results;
  }

  for (const page of pages) {
    if (page.title.toLowerCase().includes(searchTerm) && add(page.title)) return results;
  }
  for (const page of pages) {
    for (const block of getAllBlocksFlat(page.blocks)) {
      const content = getVisibleBlockContent(block.content);
      if (content.toLowerCase().includes(searchTerm)) {
        if (add(page.title, content.slice(0, 100))) return results;
        break;
      }
    }
  }
  return results;
}
