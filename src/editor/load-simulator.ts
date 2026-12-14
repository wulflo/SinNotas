/**
 * Estimador de carga de repaso (puro, sin DOM).
 *
 * Modelo sencillo sobre la curva de FSRS: repasar justo en la retención
 * deseada R multiplica el intervalo por `g(R) = (81/19)·(R⁻² − 1)`. En R = 0,9
 * el intervalo se mantiene (g = 1); con R menor el intervalo crece más y con R
 * mayor crece menos (más repasos). Es una estimación, no el motor completo.
 */

export interface LoadSimulationInput {
  /** Tarjetas activas del mazo. */
  cards: number;
  /** Repasos máximos por día (límite diario). */
  capacityPerDay: number;
  /** Retención deseada (0,7–0,97). */
  desiredRetention: number;
  horizonDays?: number;
  /** Estabilidad inicial media, en días. */
  initialStabilityDays?: number;
}

export interface LoadSimulationDay {
  day: number;
  due: number;
  reviewed: number;
  backlog: number;
}

export interface LoadSimulationResult {
  days: LoadSimulationDay[];
  totalReviews: number;
  peakBacklog: number;
  daysOverCapacity: number;
  /** Factor de crecimiento del intervalo por repaso.
   */
  growth: number;
}

/** Muestra máxima de tarjetas simuladas; el resto se escala. */
export const LOAD_SIMULATION_SAMPLE = 20_000;

/** Crecimiento del intervalo al repasar con retención `retention`. */
export function stabilityGrowth(retention: number): number {
  const r = Math.min(0.97, Math.max(0.7, retention));
  return (81 / 19) * (1 / (r * r) - 1);
}

export function simulateReviewLoad(input: LoadSimulationInput): LoadSimulationResult {
  const horizon = Math.max(1, Math.round(input.horizonDays ?? 365));
  const total = Math.max(0, Math.round(input.cards));
  const growth = stabilityGrowth(input.desiredRetention);
  if (total === 0) {
    return { days: [], totalReviews: 0, peakBacklog: 0, daysOverCapacity: 0, growth };
  }

  const sample = Math.min(total, LOAD_SIMULATION_SAMPLE);
  const scale = total / sample;
  const capacity = Math.max(0, Math.round(input.capacityPerDay));
  const stability = Array.from({ length: sample }, (_, index) =>
    Math.max(0.5, input.initialStabilityDays ?? 1) * (0.5 + (index % 10) / 10)
  );
  const nextDue = stability.map((value) => Math.max(1, Math.round(value)));
  const days: LoadSimulationDay[] = [];
  let totalReviews = 0;
  let peakBacklog = 0;
  let daysOverCapacity = 0;

  for (let day = 1; day <= horizon; day += 1) {
    let due = 0;
    for (let index = 0; index < sample; index += 1) {
      if (nextDue[index] <= day) due += 1;
    }
    const reviewed = Math.min(due, capacity);
    let looked = 0;
    for (let index = 0; index < sample && looked < reviewed; index += 1) {
      if (nextDue[index] > day) continue;
      stability[index] *= growth;
      nextDue[index] = day + Math.max(1, Math.round(stability[index]));
      looked += 1;
    }
    const backlog = due - reviewed;
    if (backlog > 0) daysOverCapacity += 1;
    peakBacklog = Math.max(peakBacklog, backlog);
    totalReviews += reviewed;
    days.push({
      day,
      due: Math.round(due * scale),
      reviewed: Math.round(reviewed * scale),
      backlog: Math.round(backlog * scale),
    });
  }

  return {
    days,
    totalReviews: Math.round(totalReviews * scale),
    peakBacklog: Math.round(peakBacklog * scale),
    daysOverCapacity,
    growth,
  };
}
