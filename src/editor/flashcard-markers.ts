/**
 * Utilidades puras para detectar y quitar los marcadores que convierten un
 * bullet en flashcard. Viven fuera de `desktop.ts` para poder probarlas sin
 * DOM y para que todas las rutas de borrado (menú contextual, explorador,
 * mantenimiento y ajustes avanzados) usen exactamente la misma primitiva.
 */
import { isSystemPropertyLine, stripCardTag } from "./markdown";

/** Separa las líneas `clave:: valor` del texto visible de un bloque. */
export function splitBlockProperties(content: string): { text: string; properties: string[] } {
  const textLines: string[] = [];
  const properties: string[] = [];
  content.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (/^[\w-]+::\s*.*$/i.test(trimmed)) properties.push(trimmed);
    else textLines.push(line);
  });
  return { text: textLines.join("\n"), properties };
}

const cardPropertyPattern =
  /^(?:card-[a-z-]+|last-reviewed|interval-days|ease-factor|due-date|image-occlusions)::/i;

/**
 * Eliminaciones cloze con llaves: `{{texto}}`, `{{cloze texto}}` o
 * `{{cN::texto}}`. Misma forma que el patrón del renderizador de Markdown
 * (`markdown.ts`), acotada a 500 caracteres por eliminación.
 */
export const BRACE_CLOZE_PATTERN = /\{\{(?:c\d+::|cloze\s+)?[^}\n]{1,500}\}\}/g;

/** `{{query …}}` es una consulta del editor, no una eliminación cloze. */
function isQueryBlock(matched: string): boolean {
  return /^query(\s|$)/i.test(matched.slice(2, -2));
}

/** Eliminaciones `{{...}}` de un texto; 0 si no hay ninguna (las consultas no cuentan). */
export function countBraceClozeDeletions(text: string): number {
  return (text.match(BRACE_CLOZE_PATTERN) || []).filter((matched) => !isQueryBlock(matched))
    .length;
}

/** Indica si el contenido de un bloque genera algún tipo de tarjeta. */
export function isFlashcardBlockContent(content: string): boolean {
  const { text, properties } = splitBlockProperties(content);
  // Tipos soportados: básica con `#card`, cloze con `==…==` o `{{…}}`, y
  // oclusión de imagen. El formato inline `Pregunta :: Respuesta` ya NO genera
  // tarjeta; `::` sigue siendo válido solo para propiedades (`card-s::`).
  return (
    /#card\b/i.test(text) ||
    /==[^=\n]{1,500}==/.test(text) ||
    countBraceClozeDeletions(text) > 0 ||
    properties.some((property) => /^image-occlusions::/i.test(property))
  );
}

/**
 * Quita los marcadores de flashcard conservando el texto y, sobre todo, la
 * indentación de cada línea. El anterior implementation aplicaba `trim()` al
 * bloque completo, que eliminaba los espacios iniciales de la última línea y
 * desplazaba hacia la izquierda los bullets anidados al guardar la nota.
 */
export function removeFlashcardMarkers(content: string): string {
  const keptLines = content
    .split(/\r?\n/)
    .filter((line) => !cardPropertyPattern.test(line.trim()));
  const { properties } = splitBlockProperties(keptLines.join("\n"));
  // Solo las propiedades de sistema se conservan como propiedades. Una línea
  // `clave:: valor` que no sea de sistema es texto visible con un separador de
  // tarjeta: hay que convertirlo en puntuación, igual que en las líneas de texto.
  const systemProperties = properties.filter((property) => isSystemPropertyLine(property));
  const visibleSource = keptLines.filter((line) => !systemProperties.includes(line.trim()));

  const visibleLines = visibleSource.map((line) => {
    // La indentación es estructural en el outliner: se preserva tal cual.
    const indentation = line.match(/^[ \t]*/)?.[0] ?? "";
    let body = line.slice(indentation.length);
    // Cloze: {{c1::texto}}, {{cloze texto}} o {{texto}} → texto. Las consultas
    // del editor ({{query …}}) se conservan: no son marcadores de tarjeta.
    body = body.replace(/\{\{(?:c\d+::|cloze\s+)?([^}\n]*)\}\}/gi, (matched, inner: string) =>
      /^query(\s|$)/i.test(inner) ? matched : inner
    );
    // Resaltado usado como cloze: ==texto== → texto.
    body = body.replace(/==([^=\n]+)==/g, "$1");
    // Etiquetas de tarjeta.
    body = stripCardTag(body).replace(/#flashcards?\b/gi, "");
    return `${indentation}${body.replace(/[ \t]+$/g, "")}`;
  });

  // Solo se recortan las líneas vacías sobrantes al final; nunca se toca la
  // indentación inicial ni se colapsan líneas en blanco intermedias.
  while (visibleLines.length > 0 && visibleLines[visibleLines.length - 1].trim() === "") {
    visibleLines.pop();
  }

  return [visibleLines.join("\n"), ...systemProperties].filter((part) => part.length > 0).join("\n");
}
