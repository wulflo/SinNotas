import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FSRSEngine } from "./fsrs";
import { classifyQueue, decideSchedule, type SchedulerCard } from "./scheduler";

// Hora fija: un paso corto no debe cruzar la medianoche según cuándo corra.
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T12:00:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

const engine = new FSRSEngine();
const lastWeek = new Date(Date.now() - 7 * 86_400_000).toISOString();

const newCard: SchedulerCard = {
  stability: 0,
  difficulty: 5,
  reps: 0,
  lapses: 0,
  state: 0,
};

const reviewCard: SchedulerCard = {
  stability: 50,
  difficulty: 5,
  stabilityFast: 40,
  reps: 10,
  lapses: 2,
  state: 2,
  lastReviewDate: lastWeek,
};

describe("tabla de transiciones (C2)", () => {
  it("New + Again vuelve al paso 1 y queda intradía", () => {
    const decision = decideSchedule(engine, newCard, 1);
    expect(decision.item.state).toBe(1);
    expect(decision.item.learningStep).toBe(0);
    expect(decision.intervalText).toBe("1m");
    expect(decision.queue).toBe("intraday");
    expect(decision.lapsed).toBe(false);
  });

  it("New + Hard en el paso 1 promedia los dos primeros pasos", () => {
    expect(decideSchedule(engine, newCard, 2).intervalText).toBe("6m");
  });

  it("New + Good avanza al siguiente paso", () => {
    const decision = decideSchedule(engine, newCard, 3);
    expect(decision.item.learningStep).toBe(1);
    expect(decision.intervalText).toBe("10m");
  });

  it("New + Easy gradúa de inmediato", () => {
    const decision = decideSchedule(engine, newCard, 4);
    expect(decision.item.state).toBe(2);
    expect(decision.intervalDays).toBeGreaterThanOrEqual(1);
    expect(decision.queue).toBe("review");
  });

  it("Learning en el último paso + Good gradúa a Review", () => {
    const card: SchedulerCard = {
      ...newCard,
      stability: 2,
      state: 1,
      learningStep: 1,
      lastReviewDate: lastWeek,
    };
    const decision = decideSchedule(engine, card, 3, { elapsedDays: 10 / 1440 });
    expect(decision.item.state).toBe(2);
    expect(decision.item.learningStep).toBeUndefined();
    expect(decision.intervalDays).toBeGreaterThanOrEqual(1);
  });

  it("Review + Again entra en relearning y cuenta un lapso", () => {
    const decision = decideSchedule(engine, reviewCard, 1, { elapsedDays: 20 });
    expect(decision.item.state).toBe(3);
    expect(decision.lapsed).toBe(true);
    expect(decision.item.lapses).toBe(3);
    expect(decision.intervalText).toBe("10m");
  });

  it("Review + Hard/Good/Easy siguen en Review", () => {
    for (const rating of [2, 3, 4] as const) {
      const decision = decideSchedule(engine, reviewCard, rating, { elapsedDays: 20 });
      expect(decision.item.state, String(rating)).toBe(2);
      expect(decision.queue, String(rating)).toBe("review");
      expect(decision.lapsed, String(rating)).toBe(false);
    }
  });

  it("Again repetido en aprendizaje no suma lapso", () => {
    const card: SchedulerCard = { ...newCard, stability: 1, state: 1, learningStep: 0 };
    const decision = decideSchedule(engine, card, 1);
    expect(decision.lapsed).toBe(false);
    expect(decision.item.lapses).toBe(0);
  });

  it("un paso de 10 h a las 18:00 cruza el día y pasa a interday", () => {
    const lateEngine = new FSRSEngine({ learningSteps: [1 / 24, 10 / 24] });
    const now = new Date();
    now.setHours(18, 0, 0, 0);
    const decision = decideSchedule(lateEngine, newCard, 3, { now });
    // El paso que cruza la medianoche se programa al día siguiente (1d).
    expect(decision.intervalText).toBe("1d");
    expect(decision.crossesDay).toBe(true);
    expect(decision.queue).toBe("interday");
  });

  it("marca candidato a sanguijuela al alcanzar el umbral", () => {
    const card: SchedulerCard = { ...reviewCard, lapses: 7 };
    const decision = decideSchedule(engine, card, 1, { elapsedDays: 3, leechThreshold: 8 });
    expect(decision.item.lapses).toBe(8);
    expect(decision.leechCandidate).toBe(true);
  });
});

describe("classifyQueue", () => {
  it("Review siempre va a la cola de repaso", () => {
    expect(classifyQueue({ state: 2 }, 0.5)).toEqual({ queue: "review", crossesDay: false });
  });

  it("un paso corto dentro del mismo día queda intradía", () => {
    const now = new Date();
    now.setHours(9, 0, 0, 0);
    expect(classifyQueue({ state: 1 }, 10 / 1440, now)).toEqual({
      queue: "intraday",
      crossesDay: false,
    });
  });
});

describe("paso intradía que cruza la medianoche", () => {
  it("pasa a 1 día y a la cola interday", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 23, 0, 0));
    const lateEngine = new FSRSEngine({ learningSteps: [1 / 24, 6 / 24] });
    const decision = decideSchedule(lateEngine, newCard, 3);
    expect(decision.intervalDays).toBe(1);
    expect(decision.crossesDay).toBe(true);
    expect(decision.queue).toBe("interday");
    vi.useRealTimers();
  });

  it("conserva el paso exacto si cabe en el mismo día", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 8, 0, 0));
    const lateEngine = new FSRSEngine({ learningSteps: [1 / 24, 6 / 24] });
    const decision = decideSchedule(lateEngine, newCard, 3);
    expect(decision.intervalDays).toBeCloseTo(6 / 24, 5);
    expect(decision.crossesDay).toBe(false);
    expect(decision.queue).toBe("intraday");
    vi.useRealTimers();
  });
});
