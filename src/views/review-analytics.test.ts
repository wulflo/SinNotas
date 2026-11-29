import { describe, expect, it } from "vitest";
import {
  buildReviewAnalytics,
  formatHour,
  formatWeekday,
} from "./review-analytics";
import type { ReviewProgressEvent } from "../store/review-progress";

type Entry = Pick<ReviewProgressEvent, "date" | "at" | "state">;

function entry(date: string, hour = 10, state: ReviewProgressEvent["state"] = "applied"): Entry {
  return { date, at: `${date}T${String(hour).padStart(2, "0")}:30:00`, state };
}

const now = new Date(2026, 10, 28, 12);

describe("buildReviewAnalytics", () => {
  it("calcula racha actual, más larga y más corta ignorando deshechos", () => {
    const entries = [
      entry("2026-11-26"),
      entry("2026-11-27"),
      entry("2026-11-28"),
      entry("2026-11-20"),
      entry("2026-11-10"),
      entry("2026-11-11"),
      entry("2026-11-21", 10, "undone"),
    ];
    const stats = buildReviewAnalytics(entries, now);

    expect(stats.currentStreak).toBe(3);
    expect(stats.longestStreak).toBe(3);
    expect(stats.shortestStreak).toBe(1);
    expect(stats.totalReviews).toBe(6);
    expect(stats.reviewsToday).toBe(1);
  });

  it("cuenta un solo día aunque haya varios repasos y detecta la hora punta", () => {
    const entries = [
      entry("2026-11-25", 9),
      entry("2026-11-25", 9),
      entry("2026-11-25", 9),
      entry("2026-11-26", 18),
      entry("2026-11-27", 18),
    ];
    const stats = buildReviewAnalytics(entries, now);

    expect(stats.peakHour).toBe(9);
    expect(stats.activeDays30).toBe(3);
    expect(stats.currentStreak).toBe(3);
  });

  it("elige el día y mes con más repasos y el día con menos", () => {
    const entries = [
      // lunes 2026-11-02 y 2026-11-09
      entry("2026-11-02"),
      entry("2026-11-09"),
      entry("2026-11-09"),
      // martes 2026-11-03
      entry("2026-11-03"),
      // octubre
      entry("2026-10-05"),
      entry("2026-10-06"),
      entry("2026-10-07"),
      entry("2026-10-08"),
    ];
    const stats = buildReviewAnalytics(entries, now, 2026);

    expect(stats.busiestWeekday).toBe(1); // lunes
    expect(stats.quietestWeekday).toBe(3); // miércoles, empatado con jueves
    expect(stats.busiestMonth).toBe(10);
  });

  it("devuelve vacío cuando no hay repasos aplicados", () => {
    const stats = buildReviewAnalytics([entry("2026-11-27", 10, "undone")], now);
    expect(stats).toMatchObject({
      totalReviews: 0,
      reviewsToday: 0,
      currentStreak: 0,
      longestStreak: 0,
      shortestStreak: 0,
      busiestWeekday: null,
      quietestWeekday: null,
      busiestMonth: null,
      peakHour: null,
      activeDays30: 0,
    });
  });

  it("etiqueta día y hora de forma estable", () => {
    expect(formatWeekday(1, "en")).toBe("Mon");
    expect(formatHour(9)).toBe("09:00");
  });
});
