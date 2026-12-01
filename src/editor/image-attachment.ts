/**
 * Lógica pura del bloque imagen: revelar su Markdown al editar el bullet,
 * volver a renderizarlo al salir y convertirlo en texto si se borra el
 * attachment. Se extrae de `desktop.ts` para poder probarla sin DOM.
 */

export interface ImageAttachment {
  source: string;
  alt: string;
  text: string;
}

const IMAGE_SOURCE = /\.(?:png|jpe?g|webp|svg|gif|bmp)$/i;
const INLINE_IMAGE = /^data:image\/(?:png|jpe?g|webp|svg\+xml|gif|bmp);/i;
// Acepta texto a continuación del Markdown en la misma línea (Logseq):
// `![foto](assets/foto.png) texto junto a la imagen`.
const MARKDOWN_IMAGE = /^!\[([^\]\r\n]*)\]\(([^()\r\n]+)\)\s*(.*)$/;

export function isInlineImageSource(source: string): boolean {
  return INLINE_IMAGE.test(source);
}

/** `data:` no tiene ruta que mostrar: no se inventa un link falso. */
export function shouldRevealAttachment(source: string): boolean {
  return !isInlineImageSource(source);
}

export function buildAttachmentMarkdown(attachment: ImageAttachment): string {
  const markdown = `![${attachment.alt}](${attachment.source})`;
  return attachment.text ? `${markdown}\n${attachment.text}` : markdown;
}

export function parseImageAttachment(markdown: string): ImageAttachment | null {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const match = lines[0].trim().match(MARKDOWN_IMAGE);
  if (!match) return null;
  const source = match[2].trim();
  if (!INLINE_IMAGE.test(source) && !IMAGE_SOURCE.test(source.split(/[?#]/, 1)[0])) return null;
  const inlineText = match[3]?.trim() || "";
  return {
    source,
    alt: match[1],
    text: [inlineText, ...lines.slice(1)].join("\n").trim(),
  };
}

export type EditedAttachment =
  | { kind: "image"; attachment: ImageAttachment }
  | { kind: "text"; text: string };

/** Al salir del editor: imagen válida, o texto plano si se borró el attachment. */
export function resolveEditedAttachment(markdown: string): EditedAttachment {
  const parsed = parseImageAttachment(markdown);
  return parsed ? { kind: "image", attachment: parsed } : { kind: "text", text: markdown.trim() };
}
