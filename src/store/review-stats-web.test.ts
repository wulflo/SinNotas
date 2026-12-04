// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { incrementReviewStats, serializeReviewStats } from "../editor/review-stats";
import { serializeReviewRing, type ReviewRingEvent } from "../editor/review-ring";
import {
  clearReviewScopeWeb,
  clearReviewStatsWeb,
  loadReviewRingWeb,
  loadReviewStatsWeb,
  purgeReviewRingCardsWeb,
  saveReviewRingWeb,
  saveReviewStatsWeb,
  webReviewRingKey,
  webReviewStatsMonthlyKey,
} from "./review-stats-web";

const ROOT = "/vault/demo";

function event(overrides: Partial<ReviewRingEvent> = {}): ReviewRingEvent {
  return {
    id: "r1",
    updatedAt: "2026-12-03T10:00:00.000Z",
    at: "2026-12-03T09:59:00.000Z",
    date: "2026-12-03",
    deviceId: "dev-a",
    pageId: "p-1",
    blockId: "b-1",
    cardId: "fc-basic-p-1-b-1",
    rating: 3,
    before: {},
    after: { stability: 1.2, difficulty: 5 },
    state: "applied",
    ...overrides,
  };
}

describe("espejo web de repasos", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda el mes actual y lo lee como fuente única", () => {
    const stats = incrementReviewStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 8, kind: "applied" }
    );
    saveReviewStatsWeb(ROOT, stats, 2026, 12);
    expect(localStorage.getItem(webReviewStatsMonthlyKey(ROOT, 2026, 12))).toBe(
      serializeReviewStats(stats)
    );
    expect(loadReviewStatsWeb(ROOT).days[0].hours[8].applied).toBe(1);
    expect(loadReviewStatsWeb("/otra")).toEqual({ version: 1, days: [] });
  });

  it("la lectura fusiona meses y el guardado no reescribe el pasado", () => {
    const past = incrementReviewStats(
      { version: 1, days: [] },
      { date: "2025-11-03", deviceId: "dev-a", hour: 8, kind: "applied" }
    );
    saveReviewStatsWeb(ROOT, past, 2025, 11);
    const present = incrementReviewStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 9, kind: "applied" }
    );
    saveReviewStatsWeb(ROOT, present, 2026, 12);
    expect(loadReviewStatsWeb(ROOT).days.map((day) => day.date)).toEqual([
      "2025-11-03",
      "2026-12-03",
    ]);
    expect(localStorage.getItem(webReviewStatsMonthlyKey(ROOT, 2025, 11))).toBe(
      serializeReviewStats(past)
    );
  });

  it("no reescribe un mes corrupto", () => {
    const key = webReviewStatsMonthlyKey(ROOT, 2026, 12);
    localStorage.setItem(key, "basura");
    expect(() => loadReviewStatsWeb(ROOT)).toThrow();
    expect(localStorage.getItem(key)).toBe("basura");
  });

  it("borra meses por ámbito sin tocar el ring", () => {
    const stats = incrementReviewStats(
      { version: 1, days: [] },
      { date: "2025-11-03", deviceId: "dev-a", hour: 8, kind: "applied" }
    );
    saveReviewStatsWeb(ROOT, stats, 2025, 11);
    saveReviewStatsWeb(ROOT, stats, 2026, 12);
    clearReviewStatsWeb(ROOT, "previous", 2026);
    expect(localStorage.getItem(webReviewStatsMonthlyKey(ROOT, 2025, 11))).toBeNull();
    expect(localStorage.getItem(webReviewStatsMonthlyKey(ROOT, 2026, 12))).not.toBeNull();
  });

  it("guarda el ring, lo purga por tarjeta y aplica ámbitos", () => {
    saveReviewRingWeb(ROOT, {
      version: 1,
      events: [event(), event({ id: "r2", cardId: "fc-basic-p-1-b-2" })],
    });
    expect(loadReviewRingWeb(ROOT).events).toHaveLength(2);
    expect(localStorage.getItem(webReviewRingKey(ROOT))).toContain("SINNOTAS-REVIEW-RING:v1");

    expect(purgeReviewRingCardsWeb(ROOT, ["fc-basic-p-1-b-1"]).events.map((e) => e.id)).toEqual([
      "r2",
    ]);

    localStorage.removeItem(webReviewRingKey(ROOT));
    saveReviewRingWeb(ROOT, {
      version: 1,
      events: [
        event({ id: "old", at: "2025-06-01T10:00:00.000Z" }),
        event({ id: "current", at: "2026-12-03T10:00:00.000Z" }),
      ],
    });
    clearReviewScopeWeb(ROOT, "previous", 2026);
    expect(loadReviewRingWeb(ROOT).events.map((e) => e.id)).toEqual(["current"]);
  });

  it("el ring se serializa con el mismo contrato", () => {
    const ring = { version: 1 as const, events: [event()] };
    saveReviewRingWeb(ROOT, ring);
    expect(localStorage.getItem(webReviewRingKey(ROOT))).toBe(serializeReviewRing(ring));
  });
});
