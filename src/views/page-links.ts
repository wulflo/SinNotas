/**
 * Lógica de las columnas «Etiquetas», «Enlaces entrantes» y «Enlaces salientes»
 * de Todas las páginas. Funciones puras y acotadas para no recorrer la bóveda
 * de más desde el render.
 */
import { getAllBlocksFlat } from "../editor/tree-engine";
import { splitBlockProperties } from "../editor/flashcard-markers";
import type { PageData } from "../types";

/** Tope defensivo de etiquetas por nota (una nota manipulada no infla la UI). */
export const PAGE_TAG_LIMIT = 500;

const TAG_PATTERN = /(^|[\s(])#([\p{L}\p{N}_/-]+)/gu;
const WIKILINK_PATTERN = /\[\[([^\]|#\n]+)(?:[#|][^\]]*)?\]\]/g;

/** Contenido visible de los bloques, sin propiedades internas (`::`). */
function visibleBlocks(page: PageData): string[] {
  return getAllBlocksFlat(page.blocks).map(
    (block) => splitBlockProperties(block.content).text
  );
}

/** Etiquetas `#tema` visibles de una nota, sin duplicados. */
export function pageTags(page: PageData): string[] {
  const tags = new Set<string>();
  for (const content of visibleBlocks(page)) {
    for (const match of content.matchAll(TAG_PATTERN)) {
      const tag = match[2];
      if (!tag) continue;
      // `#card` es un marcador del sistema, no una etiqueta de usuario.
      if (tag.toLocaleLowerCase() === "card") continue;
      tags.add(tag);
      if (tags.size >= PAGE_TAG_LIMIT) return [...tags];
    }
  }
  return [...tags];
}

/** Títulos destino de los `[[enlaces]]` de la nota, sin duplicados. */
export function outgoingLinkTitles(page: PageData): string[] {
  const titles = new Set<string>();
  for (const content of visibleBlocks(page)) {
    for (const match of content.matchAll(WIKILINK_PATTERN)) {
      const title = match[1].trim();
      if (title) titles.add(title);
    }
  }
  return [...titles];
}

/**
 * Índice inverso: título (en minúsculas) → notas que enlazan a él.
 * Se construye una sola vez por render de la tabla, no por fila. `outgoing`
 * permite reutilizar una caché por nota en vez de reescanear sus bloques.
 */
export function incomingLinksByTitle(
  pages: readonly PageData[],
  outgoing: (page: PageData) => readonly string[] = outgoingLinkTitles
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  for (const page of pages) {
    for (const title of outgoing(page)) {
      const key = title.toLocaleLowerCase();
      const list = index.get(key) ?? [];
      list.push(page.title);
      index.set(key, list);
    }
  }
  return index;
}
