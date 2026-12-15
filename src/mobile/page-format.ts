/**
 * Formato Markdown sobre la selección de un textarea del editor de página Mobile.
 */
import { applyFormatting } from "../editor/tree-engine";

export type PageFormat = "bold" | "italic" | "underline" | "strike";

export const PAGE_FORMAT_WRAPPERS: Record<PageFormat, readonly [string, string]> = {
  bold: ["**", "**"],
  italic: ["*", "*"],
  underline: ["<u>", "</u>"],
  strike: ["~~", "~~"],
};

export interface FormattedSelection {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

/**
 * Aplica el formato y calcula la selección resultante: con texto seleccionado
 * queda sobre el mismo texto (dentro de los delimitadores); sin selección, el
 * caret se coloca antes del cierre para escribir dentro.
 */
export function formatSelection(
  value: string,
  start: number,
  end: number,
  format: PageFormat
): FormattedSelection {
  const next = applyFormatting(value, format, start, end);
  const [opening, closing] = PAGE_FORMAT_WRAPPERS[format];
  const selectionStart = end > start ? start + opening.length : next.length - closing.length;
  const selectionEnd = end > start ? selectionStart + end - start : selectionStart;
  return { value: next, selectionStart, selectionEnd };
}

/** Aplica el formato al textarea y emite `input` como una tecla. */
export function applyPageFormat(textarea: HTMLTextAreaElement, format: PageFormat): void {
  const { value, selectionStart, selectionEnd } = formatSelection(
    textarea.value,
    textarea.selectionStart ?? 0,
    textarea.selectionEnd ?? 0,
    format
  );
  textarea.value = value;
  textarea.setSelectionRange(selectionStart, selectionEnd);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
}
