/**
 * Render del editor de nota Mobile (F6.2).
 *
 * El renderer genérico de Markdown (`renderMarkdownToHtml`) está pensado para
 * tarjetas y retroenlaces: no quita propiedades del sistema, no convierte
 * `#card` en chip y escapa las imágenes inline. El editor de nota necesita un
 * render equivalente al de Desktop sin arrastrar `desktop.ts` a la build
 * Mobile. Estas funciones son la única frontera entre el contenido guardado
 * (siempre completo, con propiedades) y lo que se pinta en el bullet.
 */
import { splitBlockProperties } from "../editor/flashcard-markers";
import {
  buildAttachmentMarkdown,
  parseImageAttachment,
  type ImageAttachment,
} from "../editor/image-attachment";
import { renderMarkdownTableToHtml, renderMarkdownToHtml, sanitizeHtml } from "../editor/markdown";
import { runQuery } from "../views/query-results";
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { findMarkdownTableRanges } from "../editor/markdown-table";

export interface MobileNoteBlockParts {
  /** Contenido íntegro que se edita en el `<textarea>` y se guarda. */
  raw: string;
  /** Texto visible, sin líneas `clave:: valor`. */
  visible: string;
  /** Adjunto detectado en la primera línea, con la ruta limpia (`assets/…`). */
  image: ImageAttachment | null;
}

interface NoteBlockSource {
  content: string;
  type?: string;
  imageAlt?: string;
}

/**
 * Prepara el contenido de un bullet. Los bloques `image` guardan la ruta limpia
 * en `content` (ver `normalize-page.ts` y el parser Rust), así que se reconstruye
 * el Markdown canónico para el textarea y se vuelve a parsear para obtener la
 * ruta sin el `![…](…)` que rompía `resolveImageUrl`.
 */
export function parseMobileNoteBlock(block: NoteBlockSource): MobileNoteBlockParts {
  const content = block.content || "";
  // Si el contenido ya es Markdown de adjunto (por ejemplo al re-renderizar el
  // `<textarea>`), se respeta tal cual. Solo se reconstruye cuando el vault
  // guardó la ruta limpia en un bloque `image`.
  const alreadyMarkdown = parseImageAttachment(content) !== null;
  const raw =
    alreadyMarkdown || block.type !== "image" || !block.imageAlt
      ? content
      : buildAttachmentMarkdown({
          source: content.split(/\r?\n/)[0].trim(),
          alt: block.imageAlt,
          text: content.split(/\r?\n/).slice(1).join("\n").trim(),
        });
  const attachment = parseImageAttachment(raw);
  return {
    raw,
    visible: splitBlockProperties(raw).text.replace(/\r\n?/g, "\n"),
    // El texto junto a la imagen se pinta como preview: las propiedades de
    // sistema (`image-occlusions::`, `occlusion-mode::`, …) no son texto visible.
    image: attachment
      ? { ...attachment, text: splitBlockProperties(attachment.text).text }
      : null,
  };
}

export function replaceMobileNoteBlockText(block: Pick<BlockNode, "content">, visibleText: string): void {
  const { properties } = splitBlockProperties(block.content);
  block.content = `${visibleText}${properties.length ? `\n${properties.join("\n")}` : ""}`;
}

const INLINE_PATTERN =
  /!\[([^\]\r\n]*)\]\(([^()\r\n]+)\)|(?<![\w])#([A-Za-z][\w-]*)|(\r?\n)/g;

function renderRichSegment(text: string): string {
  if (!text) return "";
  const hasBlockSyntax = /(^|\n)\s*(?:```|\$\$|\|)/.test(text);
  const html = hasBlockSyntax
    ? renderMarkdownToHtml(text)
    : text.split("\n").map((line) => `<div>${renderMarkdownToHtml(line)}</div>`).join("");
  const segment = document.createElement("div");
  segment.innerHTML = sanitizeHtml(html);

  const walker = document.createTreeWalker(segment, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);

  for (const node of textNodes) {
    const value = node.nodeValue;
    if (!value) continue;
    const parent = node.parentElement;
    // Dentro de código, maths o enlaces el Markdown es texto literal.
    if (parent && /^(?:CODE|PRE|A)$/.test(parent.tagName)) continue;
    if (!INLINE_PATTERN.test(value)) {
      INLINE_PATTERN.lastIndex = 0;
      continue;
    }
    INLINE_PATTERN.lastIndex = 0;

    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of value.matchAll(INLINE_PATTERN)) {
      const index = match.index ?? 0;
      if (index > last) fragment.appendChild(document.createTextNode(value.slice(last, index)));
      const [full, alt, source, tag] = match;
      if (source !== undefined) {
        const attachment = parseImageAttachment(`![${alt}](${source})`);
        if (attachment) {
          const image = document.createElement("img");
          image.className = "mobile-page-image block-image-node";
          image.alt = attachment.alt;
          image.dataset.imageSource = attachment.source;
          image.loading = "lazy";
          image.decoding = "async";
          image.draggable = false;
          fragment.appendChild(image);
        } else {
          fragment.appendChild(document.createTextNode(full));
        }
      } else if (tag !== undefined) {
        const chip = document.createElement("span");
        chip.className = "editor-tag";
        chip.textContent = `#${tag}`;
        fragment.appendChild(chip);
      } else {
        fragment.appendChild(document.createElement("br"));
      }
      last = index + full.length;
    }
    if (last < value.length) fragment.appendChild(document.createTextNode(value.slice(last)));
    node.parentNode?.replaceChild(fragment, node);
  }

  return segment.innerHTML;
}

function renderMarkdownSegment(text: string): string {
  const tableRanges = findMarkdownTableRanges(text);
  if (tableRanges.length === 0) return renderRichSegment(text);

  let html = "";
  let currentPos = 0;
  for (const range of tableRanges) {
    html += renderRichSegment(text.slice(currentPos, range.index));
    html += `<div class="mobile-page-table-wrap">${renderMarkdownTableToHtml(range.model)}</div>`;
    currentPos = range.index + range.length;
  }
  return html + renderRichSegment(text.slice(currentPos));
}

function createQueryResult(queryText: string, pages: readonly PageData[]): HTMLElement {
  const query = document.createElement("div");
  query.className = "query-result-container";
  query.dataset.query = queryText;

  const label = document.createElement("div");
  label.className = "query-label";
  label.textContent = `${translate("Consulta:")} ${queryText}`;
  query.appendChild(label);

  const results = document.createElement("div");
  results.className = "query-results";
  const matches = runQuery(pages, queryText);
  if (matches.length === 0) {
    const empty = document.createElement("div");
    empty.className = "query-no-results";
    empty.textContent = translate("No se encontraron resultados");
    results.appendChild(empty);
  } else {
    for (const match of matches) {
      const item = document.createElement("div");
      item.className = "query-result-item";
      const link = document.createElement("a");
      link.className = "query-result-link";
      link.href = "#";
      link.dataset.queryPageTitle = match.title;
      link.textContent = match.title;
      item.appendChild(link);
      if (match.snippet) {
        const snippet = document.createElement("div");
        snippet.className = "query-result-snippet";
        snippet.textContent = match.snippet;
        item.appendChild(snippet);
      }
      results.appendChild(item);
    }
  }
  query.appendChild(results);
  return query;
}

/**
 * Pinta el texto visible de un bullet con saneado, chips de etiquetas, saltos
 * de línea e imágenes inline. Las imágenes se crean SIN `src`: la superficie
 * Mobile resuelve `data-image-source` de forma asíncrona (blob/SAF).
 */
export function renderNoteBlockHtml(text: string, pages: readonly PageData[] = []): string {
  const queryPattern = /\{\{query\s*([^}]*)\}\}/gi;
  let html = "";
  let currentPos = 0;
  for (const match of text.matchAll(queryPattern)) {
    const index = match.index ?? 0;
    html += renderMarkdownSegment(text.slice(currentPos, index));
    html += createQueryResult(match[1].trim(), pages).outerHTML;
    currentPos = index + match[0].length;
  }
  return html + renderMarkdownSegment(text.slice(currentPos));
}
