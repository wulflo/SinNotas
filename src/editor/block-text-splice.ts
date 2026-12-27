import type { BlockNode } from "../types";
import { getVisibleBlockContent } from "../views/query-results";
import { setVisibleBlockContent } from "./content-editable";

/**
 * Splice de texto sobre el contenido visible de un bloque, de la misma forma
 * que la ruta del menú contextual de pegado. `start`/`end` son offsets del
 * texto visible y `text` se inserta entre esos offsets.
 */
export function spliceTextIntoBlockContent(
  block: BlockNode,
  start: number,
  end: number,
  text: string
): void {
  if (start < 0 || end < start) return;
  const content = getVisibleBlockContent(block.content);
  if (end > content.length) return;
  setVisibleBlockContent(block, content.slice(0, start) + text + content.slice(end));
}
