/**
 * Utilidades de texto de las ecuaciones: delimitar LaTeX para el parser real
 * de la app y localizar la ecuación bajo el cursor.
 *
 * Reglas del parser (src/editor/markdown.ts):
 * - En línea: `$…$` sin saltos de línea, contenido 1–500 chars, sin `$` dentro
 *   y sin otro `$` pegado a los delimitadores.
 * - Bloque: `$$…$$` con la apertura al inicio de línea y el cierre al final.
 */
import type { EquationMode } from "./equation-model";

/** Máximo de contenido en línea que acepta el parser. */
export const INLINE_MATH_MAX = 500;

/**
 * Texto exacto que acepta el parser. El bloque se entrega en líneas propias;
 * en línea se colapsan saltos y se quitan los `$` (romperían el delimitador).
 */
export function wrapEquation(latex: string, mode: EquationMode): string {
  const singleLine = latex.replace(/\s*\r?\n\s*/g, " ").trim();
  if (mode === "block") return `$$\n${singleLine}\n$$`;
  let safe = singleLine.replace(/\$/g, "");
  // KaTeX pinta las fracciones en línea en estilo texto (numeradores
  // diminutos). Forzar `\displaystyle` las mantiene legibles.
  if (/\\[dt]?frac\b/.test(safe) && !/^\\displaystyle\b/.test(safe)) {
    safe = `\\displaystyle ${safe}`;
  }
  return `$${safe.slice(0, INLINE_MATH_MAX)}$`;
}

export interface EquationRange {
  /** Índice del primer carácter del rango completo, delimitadores incluidos. */
  start: number;
  end: number;
  mode: EquationMode;
  latex: string;
}

/** Ecuación `$…$` o `$$…$$` que contiene el cursor, si la hay. */
export function findEquationAtCaret(text: string, caret: number): EquationRange | null {
  const blockPattern = /(^|\n)\$\$([\s\S]*?)\$\$(?=\n|$)/g;
  for (const match of text.matchAll(blockPattern)) {
    const start = (match.index ?? 0) + match[1].length;
    const end = start + match[0].length - match[1].length;
    if (caret > start && caret < end) {
      return { start, end, mode: "block", latex: match[2].trim() };
    }
  }

  const inlinePattern = /(?<![\\$])\$(?!\$)([^$\n]{1,500}?)\$(?!\$)/g;
  for (const match of text.matchAll(inlinePattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (caret > start && caret < end) {
      return { start, end, mode: "inline", latex: match[1] };
    }
  }
  return null;
}

/**
 * Sustituye el rango [start, end) por la ecuación y devuelve el texto y el
 * cursor final. En bloque garantiza que los `$$` queden en líneas propias.
 */
export function insertEquationText(
  text: string,
  start: number,
  end: number,
  latex: string,
  mode: EquationMode
): { text: string; caret: number } {
  const before = text.slice(0, start);
  const after = text.slice(end);
  let insertion = wrapEquation(latex, mode);
  let prefix = "";
  let suffix = "";
  if (mode === "block") {
    if (before && !before.endsWith("\n")) prefix = "\n";
    if (after && !after.startsWith("\n")) suffix = "\n";
  } else {
    // Dos ecuaciones en línea pegadas (`$a$$b$`) no las reconoce el parser:
    // se separan con un espacio.
    if (before.endsWith("$")) prefix = " ";
    if (after.startsWith("$")) suffix = " ";
  }
  insertion = `${prefix}${insertion}${suffix}`;
  return {
    text: before + insertion + after,
    caret: before.length + prefix.length + wrapEquation(latex, mode).length,
  };
}
