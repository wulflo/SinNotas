/**
 * Intermediario entre el motor FSRS-7 y la app.
 *
 * El motor calcula la memoria (estabilidad lenta/rápida y dificultad); este
 * módulo interpreta el estado de la tarjeta y la calificación para devolver una
 * decisión completa: siguiente estado, intervalo, cola destino y efectos
 * (lapso, candidato a sanguijuela). No toca DOM ni disco.
 *
 * Referencias de comportamiento (documentación pública de FSRS): una tarjeta
 * en aprendizaje no se programa como una madura; los repasos del mismo día usan
 * la traza rápida; un paso que cruza la medianoche pasa a `interday` y cuenta
 * contra el límite de repasos.
 */
import {
  DAY_MS,
  type CardState,
  type FSRSEngine,
  type FSRSItem,
  type FSRSRating,
} from "./fsrs";

/** Cola a la que entra la tarjeta después de responder. */
export type QueueKind = "intraday" | "interday" | "review";

export interface SchedulerCard {
  stability: number;
  difficulty: number;
  stabilityFast?: number;
  reps: number;
  lapses: number;
  state: CardState;
  lastReviewDate?: string;
  learningStep?: number;
}

export interface SchedulerOptions {
  /** Instante de la respuesta (para clasificar día y cola). */
  now?: Date;
  /** Días transcurridos hasta la respuesta, fraccionarios. */
  elapsedDays?: number;
  /** Umbral de sanguijuela del mazo; sin valor no se evalúa. */
  leechThreshold?: number;
}

export interface SchedulerDecision {
  item: FSRSItem;
  intervalDays: number;
  intervalText: string;
  queue: QueueKind;
  /** El paso cruza la medianoche (pasa a interday). */
  crossesDay: boolean;
  /** Again desde Review: cuenta lapso. */
  lapsed: boolean;
  /** Alcanza el umbral de sanguijuela tras responder. */
  leechCandidate: boolean;
}

/**
 * Clasifica la cola destino. Un paso intradía se queda en `intraday`; si
 * cruza la medianoche pasa a `interday`; al graduarse entra en `review`.
 */
export function classifyQueue(
  item: Pick<FSRSItem, "state">,
  intervalDays: number,
  now: Date = new Date()
): { queue: QueueKind; crossesDay: boolean } {
  if (item.state === 2) return { queue: "review", crossesDay: false };
  const due = new Date(now.getTime() + Math.max(0, intervalDays) * DAY_MS);
  const crossesDay = due.toDateString() !== now.toDateString();
  return { queue: crossesDay ? "interday" : "intraday", crossesDay };
}

/** Decide la programación de una respuesta. Pura salvo el motor que recibe. */
export function decideSchedule(
  engine: FSRSEngine,
  card: SchedulerCard,
  rating: FSRSRating,
  options: SchedulerOptions = {}
): SchedulerDecision {
  const preview = engine.previewRatings(
    schedulerItem(card),
    options.elapsedDays ?? 0,
    options.now
  )[rating];
  return interpretPreview(card, rating, preview, options);
}

/** Las cuatro calificaciones desde el mismo estado, con una sola pasada del motor. */
export function decideAllSchedules(
  engine: FSRSEngine,
  card: SchedulerCard,
  options: SchedulerOptions = {}
): Record<FSRSRating, SchedulerDecision> {
  const previews = engine.previewRatings(
    schedulerItem(card),
    options.elapsedDays ?? 0,
    options.now
  );
  return {
    1: interpretPreview(card, 1, previews[1], options),
    2: interpretPreview(card, 2, previews[2], options),
    3: interpretPreview(card, 3, previews[3], options),
    4: interpretPreview(card, 4, previews[4], options),
  };
}

function schedulerItem(card: SchedulerCard): FSRSItem {
  return {
    stability: card.stability,
    difficulty: card.difficulty,
    stabilityFast: card.stabilityFast,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReviewDate: card.lastReviewDate,
    learningStep: card.learningStep,
  };
}

/** Traduce la salida del motor a la decisión de la app (única interpretación). */
export function interpretPreview(
  card: SchedulerCard,
  rating: FSRSRating,
  preview: { item: FSRSItem; intervalDays: number; intervalText: string },
  options: SchedulerOptions = {}
): SchedulerDecision {
  const now = options.now ?? new Date();
  const { queue, crossesDay } = classifyQueue(preview.item, preview.intervalDays, now);
  // Un lapso solo cuenta al fallar desde Review (no en learning/relearning).
  const lapsed = card.state === 2 && rating === 1;
  const leechCandidate =
    options.leechThreshold !== undefined &&
    preview.item.lapses >= options.leechThreshold;
  return {
    item: preview.item,
    intervalDays: preview.intervalDays,
    intervalText: preview.intervalText,
    queue,
    crossesDay,
    lapsed,
    leechCandidate,
  };
}
