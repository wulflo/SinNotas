import { getAllBlocksFlat } from "../editor/tree-engine";
import { splitBlockProperties } from "../editor/flashcard-markers";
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

  if (searchTerm.startsWith("link:")) {
    const linkTitle = searchTerm.slice(5).trim().toLowerCase();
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
