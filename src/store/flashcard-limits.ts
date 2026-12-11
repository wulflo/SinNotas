/**
 * Límites diarios de repaso.
 *
 * Viven en el registro del mazo (un archivo pequeño por mazo) y, para el mazo
 * «Todos», en una preferencia local del dispositivo. Los repasos ya hechos hoy
 * se derivan de las propias tarjetas (`last-reviewed` en Markdown), así que no
 * hay contadores que persistir aparte.
 */

export interface FlashcardDeckLimits {
  /** Máximo de tarjetas nuevas por día; 0 = sin límite. */
  newPerDay: number;
  /** Máximo de repasos por día; 0 = sin límite. */
  reviewsPerDay: number;
}

export const DAILY_LIMITS_STORAGE_KEY = "sinnotas-flashcard-daily-limits";
export const DAILY_LIMITS_MAX = 9999;

export function unlimitedDailyLimits(): FlashcardDeckLimits {
  return { newPerDay: 0, reviewsPerDay: 0 };
}

function clampLimit(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(DAILY_LIMITS_MAX, Math.round(value)));
}

/** JSON o parcial corrupto → límites validados (0 = sin límite). */
export function normalizeDailyLimits(value: unknown): FlashcardDeckLimits {
  if (!value || typeof value !== "object") return unlimitedDailyLimits();
  const candidate = value as Partial<FlashcardDeckLimits>;
  return {
    newPerDay: clampLimit(candidate.newPerDay),
    reviewsPerDay: clampLimit(candidate.reviewsPerDay),
  };
}

export function readDailyLimits(): FlashcardDeckLimits {
  try {
    return normalizeDailyLimits(
      JSON.parse(localStorage.getItem(DAILY_LIMITS_STORAGE_KEY) || "null")
    );
  } catch {
    return unlimitedDailyLimits();
  }
}

export function writeDailyLimits(limits: FlashcardDeckLimits): void {
  try {
    localStorage.setItem(DAILY_LIMITS_STORAGE_KEY, JSON.stringify(normalizeDailyLimits(limits)));
  } catch {
    // Sin localStorage la preferencia no persiste, pero la sesión funciona.
  }
}

/** Límites efectivos de un mazo: los suyos o los globales del dispositivo. */
export function deckDailyLimits(
  deck: { limits?: Partial<FlashcardDeckLimits> } | null | undefined,
  fallback: FlashcardDeckLimits = readDailyLimits()
): FlashcardDeckLimits {
  return deck?.limits ? normalizeDailyLimits(deck.limits) : fallback;
}
