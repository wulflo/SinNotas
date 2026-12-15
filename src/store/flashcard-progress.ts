/**
 * Estadísticas de progreso de repaso del día: normalización del valor
 * guardado. La persistencia (localStorage) sigue en la vista.
 */
import { localDateKey } from "../editor/local-date";
import type { FlashcardProgressStats } from "../types";

/** Estado inicial del día, sin datos guardados. */
export function defaultFlashcardProgressStats(
  today: string = localDateKey()
): FlashcardProgressStats {
  return {
    date: today,
    reviewsToday: 0,
    totalReviews: 0,
    focusSeconds: 0,
    totalFocusSeconds: 0,
  };
}

function nonNegativeInteger(value: unknown): number {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0;
}

/** Valida un JSON guardado; cualquier campo inválido cae a su valor por defecto. */
export function normalizeFlashcardProgressStats(
  value: unknown,
  today: string = localDateKey()
): FlashcardProgressStats {
  const fallback = defaultFlashcardProgressStats(today);
  if (!value || typeof value !== "object" || Array.isArray(value)) return fallback;
  const candidate = value as Partial<FlashcardProgressStats>;
  return {
    date: typeof candidate.date === "string" ? candidate.date : today,
    reviewsToday: nonNegativeInteger(candidate.reviewsToday),
    totalReviews: nonNegativeInteger(candidate.totalReviews),
    focusSeconds: nonNegativeInteger(candidate.focusSeconds),
    totalFocusSeconds: nonNegativeInteger(candidate.totalFocusSeconds),
  };
}
