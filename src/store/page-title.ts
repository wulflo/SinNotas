/**
 * Validación del título de una nota antes de crearla o renombrarla.
 * Pura respecto a la bóveda: recibe las páginas existentes.
 */
import {
  hasInvalidDeckTitleCharacters,
  normalizeDeckTitle,
  splitDeckTitle,
} from "../deck-title";

export interface PageTitleCandidate {
  id: string;
  title: string;
}

/** Devuelve el mensaje de error o `null` si el título es válido. */
export function validatePageTitle(
  value: string,
  pageId: string,
  pages: readonly PageTitleCandidate[]
): string | null {
  const name = normalizeDeckTitle(value);
  if (!name) return "El nombre no puede estar vacío.";
  if (hasInvalidDeckTitleCharacters(splitDeckTitle(name))) {
    return 'El nombre no puede contener \ / : * ? " < > |. Para separar mazos usa →.';
  }
  const duplicate = pages.some(
    (page) =>
      page.id !== pageId &&
      normalizeDeckTitle(page.title).toLowerCase() === name.toLowerCase()
  );
  if (duplicate) return "Ya existe una nota con ese nombre. Elige otro.";
  return null;
}
