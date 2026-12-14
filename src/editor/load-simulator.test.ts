import { describe, expect, it } from "vitest";
import { simulateReviewLoad, stabilityGrowth } from "./load-simulator";

describe("simulador de carga", () => {
  it("en retención 90 % el intervalo se mantiene", () => {
    expect(stabilityGrowth(0.9)).toBeCloseTo(1, 2);
  });

  it("sin tarjetas devuelve un resultado vacío", () => {
    const result = simulateReviewLoad({ cards: 0, capacityPerDay: 100, desiredRetention: 0.9 });
    expect(result.days).toEqual([]);
    expect(result.totalReviews).toBe(0);
  });

  it("con capacidad suficiente no acumula backlog", () => {
    const result = simulateReviewLoad({
      cards: 500,
      capacityPerDay: 500,
      desiredRetention: 0.9,
      horizonDays: 60,
    });
    expect(result.peakBacklog).toBe(0);
    expect(result.totalReviews).toBeGreaterThan(0);
  });

  it("con capacidad insuficiente acumula backlog", () => {
    const result = simulateReviewLoad({
      cards: 2_000,
      capacityPerDay: 10,
      desiredRetention: 0.9,
      horizonDays: 60,
    });
    expect(result.peakBacklog).toBeGreaterThan(0);
    expect(result.daysOverCapacity).toBeGreaterThan(0);
  });

  it("más retención implica repasos más frecuentes", () => {
    const base = { cards: 1_000, capacityPerDay: 1_000, horizonDays: 120 };
    const low = simulateReviewLoad({ ...base, desiredRetention: 0.8 });
    const high = simulateReviewLoad({ ...base, desiredRetention: 0.95 });
    expect(high.totalReviews).toBeGreaterThan(low.totalReviews);
  });
});
