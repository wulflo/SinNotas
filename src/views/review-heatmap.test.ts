import { describe, expect, it } from "vitest";
import {
  buildReviewHeatmapQuipuFromMonths,
  buildReviewHeatmapYearFromStats,
  defaultHeatmapStart,
  reviewHeatmapCountsFromStats,
} from "./review-heatmap";
import type { ReviewStatsDay } from "../editor/review-stats";

function statDay(date: string, applied: number, undone = 0, deviceId = "dev-a"): ReviewStatsDay {
  const hours = Array.from({ length: 24 }, (_, hour) =>
    hour === 10 ? { applied, undone } : { applied: 0, undone: 0 }
  );
  return { date, deviceId, applied, undone, hours };
}

describe("review heatmap", () => {
  it("defaultHeatmapStart devuelve un rango inclusivo de 90 días", () => {
    expect(defaultHeatmapStart("2026-11-04")).toBe("2026-08-07");
  });
});

describe("review heatmap — desde stats anónimas", () => {
  it("cuenta el neto por día sin expandir eventos", () => {
    const counts = reviewHeatmapCountsFromStats([
      statDay("2026-01-04", 4, 0, "dev-a"),
      statDay("2026-01-04", 1, 0, "dev-b"),
      statDay("2026-01-05", 2, 1),
      statDay("2026-01-06", 1, 1),
    ]);
    expect(counts.get("2026-01-04")).toBe(5);
    expect(counts.get("2026-01-05")).toBe(1);
    expect(counts.has("2026-01-06")).toBe(false);
  });

  it("buildReviewHeatmapYearFromStats aplica niveles sobre el neto", () => {
    const months = buildReviewHeatmapYearFromStats(
      [statDay("2026-01-01", 1), statDay("2026-01-02", 4, 1), statDay("2026-01-03", 2, 2)],
      "2026-01-01",
      "2026-01-31"
    );
    const january = months[0].days;
    expect(january[0].count).toBe(1);
    expect(january[0].level).toBe(1);
    expect(january[1].count).toBe(3);
    expect(january[1].level).toBe(2);
    expect(january[2].count).toBe(0);
    expect(january[2].level).toBe(0);
  });

  it("quipu desde la cinta sin releer eventos", () => {
    const months = buildReviewHeatmapYearFromStats(
      [statDay("2026-06-15", 1), statDay("2026-06-16", 1)],
      "2026-01-01",
      "2026-12-31"
    );
    const quipu = buildReviewHeatmapQuipuFromMonths(months);
    const june = quipu.threads[5].knots.find((knot) => knot.weekStart === "2026-06-15");
    expect(june).toMatchObject({ daysStudied: 2 });
  });

  it("una vista de año completo incluye el 1 de enero en año bisiesto", () => {
    const months = buildReviewHeatmapYearFromStats([], "2024-01-01", "2024-12-31");
    expect(months).toHaveLength(12);
    expect(months[0].days[0].date).toBe("2024-01-01");
    expect(months[11].days[months[11].days.length - 1].date).toBe("2024-12-31");
  });
});
