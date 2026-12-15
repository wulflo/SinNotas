/**
 * Primitivas de edición sobre elementos `contenteditable`: serialización
 * Markdown del DOM y cálculo/colocación del caret.
 *
 * Se extrajeron de `desktop.ts` para poder reutilizarlas en otras superficies
 * (p. ej. el editor de bloques de referencia) sin duplicar la lógica.
 */
import type { BlockNode } from "../types";
import { splitTaskPrefix } from "../views/query-results";
import { splitBlockProperties } from "./flashcard-markers";
import { escapeTableCell } from "./markdown-table";

export function isBlockElement(node: Node): boolean {
  if (!(node instanceof HTMLElement) || !["DIV", "P"].includes(node.tagName)) return false;
  // Los nodos atómicos de matemáticas/código se serializan con sus propios
  // delimitadores; no deben añadir saltos de línea extra a su alrededor.
  return node.dataset.mathSource === undefined && node.dataset.codeSource === undefined;
}

export function serializeEditorNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
  if (node instanceof HTMLElement) {
    // Elementos de interfaz (por ejemplo la barra de acciones de una tabla) no
    // forman parte del contenido Markdown.
    if (node.dataset.editorUi !== undefined) return "";
    // Nodos atómicos generados al renderizar: se reconstruye el Markdown exacto.
    const mathSource = node.dataset.mathSource;
    if (mathSource !== undefined) {
      return node.dataset.mathDisplay === "true" ? `$$${mathSource}$$` : `$${mathSource}$`;
    }
    const codeSource = node.dataset.codeSource;
    if (codeSource !== undefined) {
      if (node.tagName === "CODE") return `\`${codeSource}\``;
      const language = node.dataset.codeLanguage || "";
      return `${"```"}${language}\n${codeSource}\n${"```"}`;
    }
  }
  if (node instanceof HTMLElement && node.tagName === "STRONG") {
    return `**${Array.from(node.childNodes).map(serializeEditorNode).join("")}**`;
  }
  if (node instanceof HTMLElement && node.tagName === "EM") {
    return `*${Array.from(node.childNodes).map(serializeEditorNode).join("")}*`;
  }
  if (node instanceof HTMLElement && node.tagName === "U") {
    return `<u>${Array.from(node.childNodes).map(serializeEditorNode).join("")}</u>`;
  }
  if (node instanceof HTMLElement && node.tagName === "MARK") {
    return `==${Array.from(node.childNodes).map(serializeEditorNode).join("")}==`;
  }
  if (
    node instanceof HTMLElement &&
    node.classList.contains("wikilink-anchor") &&
    node.dataset.wikilinkTitle
  ) {
    return `[[${node.dataset.wikilinkTitle}]]`;
  }
  if (node instanceof HTMLElement && node.tagName === "TABLE" && node.classList.contains("markdown-block-table")) {
    const rows = Array.from(node.querySelectorAll("tr"));
    return rows.map((row, rowIndex) => {
      const cells = Array.from(row.querySelectorAll("th, td"));
      const cellTexts = cells.map((cell) => escapeTableCell(serializeEditorNode(cell).trim()));
      const line = `| ${cellTexts.join(" | ")} |`;
      if (rowIndex === 0) {
        const separator = cells
          .map((cell) => {
            const alignment = cell instanceof HTMLElement ? cell.dataset.align : "";
            if (alignment === "center") return ":---:";
            if (alignment === "right") return "---:";
            if (alignment === "left") return ":---";
            return "---";
          })
          .join(" | ");
        return `${line}\n| ${separator} |`;
      }
      return line;
    }).join("\n");
  }
  if (node instanceof HTMLElement && node.classList.contains("query-result-container")) {
    const queryText = node.dataset.query || "";
    return `{{query ${queryText}}}`;
  }
  if (node instanceof HTMLBRElement) return "\n";

  return Array.from(node.childNodes).map((child, index) => {
    const separator = index > 0 && isBlockElement(child) ? "\n" : "";
    return separator + serializeEditorNode(child);
  }).join("");
}

export function serializeEditorContent(editor: HTMLElement): string {
  return serializeEditorNode(editor);
}

/** Offset del caret medido en el Markdown serializado del editor. */
export function getCaretOffset(element: HTMLElement): number {
  let offset = 0;
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0);
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(element);
    preCaretRange.setEnd(range.endContainer, range.endOffset);
    offset = serializeEditorNode(preCaretRange.cloneContents()).length;
  }
  return offset;
}

/** Offset del caret tal como se ve renderizado (negritas, marcas, enlaces…). */
export function getRenderedCaretOffset(element: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return getCaretOffset(element);
  const range = selection.getRangeAt(0);
  const endpoint = range.endContainer;
  if (!element.contains(endpoint) && endpoint !== element) return getCaretOffset(element);

  let offset = 0;
  let found = false;
  const visit = (node: Node): void => {
    if (found) return;
    if (node === endpoint) {
      if (node.nodeType === Node.TEXT_NODE) {
        offset += Math.min(range.endOffset, node.textContent?.length || 0);
      } else {
        for (let index = 0; index < Math.min(range.endOffset, node.childNodes.length); index += 1) {
          offset += serializeEditorNode(node.childNodes[index]).length;
        }
      }
      found = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      offset += node.textContent?.length || 0;
      return;
    }
    if (
      node instanceof HTMLElement &&
      (node.dataset.mathSource !== undefined || node.dataset.codeSource !== undefined)
    ) {
      offset += serializeEditorNode(node).length;
      return;
    }
    if (node instanceof HTMLElement && node.classList.contains("wikilink-anchor")) {
      offset += serializeEditorNode(node).length;
      return;
    }
    if (node instanceof HTMLBRElement) {
      offset += serializeEditorNode(node).length;
      return;
    }

    const delimiters = node instanceof HTMLElement
      ? node.tagName === "STRONG" ? ["**", "**"]
        : node.tagName === "EM" ? ["*", "*"]
          : node.tagName === "U" ? ["<u>", "</u>"]
            : node.tagName === "MARK" ? ["==", "=="]
              : null
      : null;
    if (delimiters) offset += delimiters[0].length;
    for (const child of Array.from(node.childNodes)) {
      visit(child);
      if (found) return;
    }
    if (delimiters) offset += delimiters[1].length;
  };
  visit(element);
  return found ? offset : getCaretOffset(element);
}

/** Coloca el caret en el offset indicado del Markdown serializado. */
export function setCaretOffset(element: HTMLElement, offset: number): void {
  const sel = window.getSelection();
  if (!sel) return;

  const range = document.createRange();
  let current = 0;
  let found = false;

  function traverse(node: Node) {
    if (found) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = (node.textContent || "").length;
      if (current + len >= offset) {
        range.setStart(node, Math.min(offset - current, len));
        range.collapse(true);
        found = true;
        return;
      }
      current += len;
    } else if (
      node instanceof HTMLElement &&
      (node.dataset.mathSource !== undefined || node.dataset.codeSource !== undefined)
    ) {
      const atomicLength = serializeEditorNode(node).length;
      if (offset <= current + atomicLength) {
        if (offset - current > atomicLength / 2) range.setStartAfter(node);
        else range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += atomicLength;
    } else if (node instanceof HTMLElement && node.classList.contains("wikilink-anchor")) {
      const linkLength = serializeEditorNode(node).length;
      if (offset <= current + linkLength) {
        if (offset - current > linkLength / 2) range.setStartAfter(node);
        else range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += linkLength;
    } else if (node instanceof HTMLImageElement && node.dataset.markdownSource) {
      const imageLength = serializeEditorNode(node).length;
      if (offset <= current + imageLength) {
        range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += imageLength;
    } else if (node instanceof HTMLBRElement) {
      if (offset <= current + 1) {
        range.setStartBefore(node);
        range.collapse(true);
        found = true;
        return;
      }
      current += 1;
    } else {
      for (let i = 0; i < node.childNodes.length; i++) {
        traverse(node.childNodes[i]);
      }
    }
  }

  traverse(element);
  if (!found) {
    range.selectNodeContents(element);
    range.collapse(false);
  }

  sel.removeAllRanges();
  sel.addRange(range);
}

/** Actualiza el texto visible conservando el prefijo de tarea y las propiedades. */
export function setVisibleBlockContent(node: BlockNode, text: string): void {
  const { properties } = splitBlockProperties(node.content);
  const { prefix } = splitTaskPrefix(splitBlockProperties(node.content).text);
  node.content = `${prefix}${text}${properties.length ? `\n${properties.join("\n")}` : ""}`;
}

export function createTextRange(editor: HTMLElement, start: number, end: number): Range | null {
  const range = document.createRange();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let current = 0;
  let started = false;
  let node = walker.nextNode();
  while (node) {
    const length = node.textContent?.length || 0;
    if (!started && start <= current + length) {
      range.setStart(node, Math.max(0, start - current));
      started = true;
    }
    if (started && end <= current + length) {
      range.setEnd(node, Math.max(0, end - current));
      break;
    }
    current += length;
    node = walker.nextNode();
  }
  return started ? range : null;
}

export function selectEditorRange(editor: HTMLElement, start: number, end: number): void {
  const selection = window.getSelection();
  if (!selection) return;
  const range = createTextRange(editor, start, end);
  if (!range) return;
  selection.removeAllRanges();
  selection.addRange(range);
}
