/**
 * Formato de fechas y textos del Listado de tarjetas. Extraído de
 * `desktop.ts` para probarlo sin el resto de la vista.
 */
import { currentLanguage, translate } from "../i18n";
import { sanitizeHtml } from "../editor/markdown";
import type { Flashcard } from "../types";
import { normalizeDeckSearchText } from "./flashcard-decks";

/** Fecha corta y hora en el idioma de la interfaz. */
export function formatFlashcardDate(value?: string): string {
  if (!value) return translate("Sin registro");
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? translate("Fecha no válida")
    : new Intl.DateTimeFormat(currentLanguage(), {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

/** Texto plano de la tarjeta para la fila (sin HTML y en una línea). */
export function plainFlashcardPreview(card: Flashcard): string {
  if (card.cardType === "image-occlusion") return translate("Imagen");
  const holder = document.createElement("div");
  holder.innerHTML = sanitizeHtml(card.question);
  return (holder.textContent || "").replace(/\s+/g, " ").trim() || translate("Sin contenido");
}

/** Texto normalizado donde busca el buscador del Listado. */
export function flashcardSearchHaystack(card: Flashcard): string {
  if (card.searchText) return card.searchText;
  return normalizeDeckSearchText(
    `${card.pageTitle} ${card.question} ${card.answer}`.replace(/<[^>]*>/g, " ")
  );
}

/** Etiqueta corta del tipo de tarjeta. */
export function flashcardTypeLabel(card: Flashcard): string {
  return card.cardType === "image-occlusion"
    ? translate("Imagen")
    : card.cardType === "cloze"
      ? translate("Cloze")
      : translate("Básica");
}
