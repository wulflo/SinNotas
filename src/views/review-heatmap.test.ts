import { describe, expect, it } from "vitest";
import {
  buildReviewHeatmapYear,
  buildReviewHeatmapQuipu,
  buildReviewHeatmapQuipuFromMonths,
  buildReviewHeatmapYearFromStats,
  defaultHeatmapStart,
  reviewHeatmapCountsFromStats,
  reviewHeatmapEntriesFromStats,
} from "./review-heatmap";
import type { ReviewStatsDay } from "../editor/review-stats";

function entry(date: string, state: "applied" | "undone" = "applied") {
  return { date, state } as const;
}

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

describe("review heatmap — cinta anual", () => {
  it("devuelve los 12 meses del año con un cuadrito por día", () => {
    const months = buildReviewHeatmapYear([], "2026-01-01", "2026-12-31");
    expect(months).toHaveLength(12);
    expect(months.map((month) => month.key)).toEqual([
      "2026-01", "2026-02", "2026-03", "2026-04",
      "2026-05", "2026-06", "2026-07", "2026-08",
      "2026-09", "2026-10", "2026-11", "2026-12",
    ]);
    expect(months.map((month) => month.days.length)).toEqual([
      31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ]);
  });

  it("cuenta solo repasos applied y aplica los cinco niveles", () => {
    const months = buildReviewHeatmapYear(
      [
        entry("2026-01-01"),
        entry("2026-01-02"), entry("2026-01-02"),
        entry("2026-01-03"), entry("2026-01-03"), entry("2026-01-03"), entry("2026-01-03"),
        entry("2026-01-04", "undone"),
      ],
      "2026-01-01",
      "2026-01-31"
    );
    const january = months[0].days;
    expect(january.slice(0, 4).map((day) => day.level)).toEqual([1, 2, 3, 0]);
    expect(january.find((day) => day.date === "2026-01-04")?.count).toBe(0);
  });

  it("deja huecos en los días fuera del rango (meses parciales)", () => {
    const months = buildReviewHeatmapYear([], "2026-11-20", "2026-12-10");
    expect(months).toHaveLength(2);
    expect(months[0].days.slice(0, 19).every((day) => day.date === null)).toBe(true);
    expect(months[0].days[19].date).toBe("2026-11-20");
    expect(months[1].days.slice(10).every((day) => day.date === null)).toBe(true);
  });

  it("limita la ventana a 365 días aunque pidan más", () => {
    const months = buildReviewHeatmapYear([], "2024-01-01", "2026-11-04");
    const days = months.flatMap((month) => month.days).filter((day) => day.date);
    expect(days).toHaveLength(365);
    expect(months.length).toBeLessThanOrEqual(13);
  });

  it("devuelve nada si la fecha final no es válida", () => {
    expect(buildReviewHeatmapYear([], "2026-01-01", "no-es-fecha")).toEqual([]);
  });
});

describe("review heatmap — quipu semanal", () => {
  const months = buildReviewHeatmapYear([], "2026-01-01", "2026-12-31");

  it("tiene doce hilos colgantes, uno por mes", () => {
    const quipu = buildReviewHeatmapQuipu(months, []);
    expect(quipu.threads).toHaveLength(12);
    expect(new Set(quipu.threads.map((thread) => thread.x)).size).toBe(12);
  });

  it("nudos rectangulares más grandes y menos separados", () => {
    const quipu = buildReviewHeatmapQuipu(months, []);
    expect(quipu.knotSize).toEqual({ width: 15, height: 9.6, radius: 2 });
    const xs = quipu.threads.map((thread) => thread.x).sort((a, b) => a - b);
    expect(xs[1] - xs[0]).toBe(20);
    expect(xs[0] + xs[xs.length - 1]).toBeCloseTo(260, 0);
  });

  it("incluye todas las semanas del año", () => {
    const quipu = buildReviewHeatmapQuipu(months, []);
    const total = quipu.threads.reduce((sum, thread) => sum + thread.knots.length, 0);
    expect(total).toBeGreaterThanOrEqual(52);
  });

  it("cuenta días distintos con repasos por semana y calcula la intensidad", () => {
    const quipu = buildReviewHeatmapQuipu(months, [
      entry("2026-06-15"),
      entry("2026-06-16"),
      entry("2026-06-16"),
      entry("2026-06-20", "undone"),
    ]);
    const june = quipu.threads[5].knots;
    const target = june.find((knot) => knot.weekStart === "2026-06-15");
    expect(target).toMatchObject({ daysStudied: 2 });
    expect(target?.intensity).toBeCloseTo(2 / 7);
  });

  it("deja intensidad cero en semanas sin estudio", () => {
    const quipu = buildReviewHeatmapQuipu(months, []);
    expect(quipu.threads.every((thread) => thread.knots.every((knot) => knot.intensity === 0))).toBe(true);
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

  it("F7.2 reviewHeatmapEntriesFromStats devuelve entradas desde stats anónimas", () => {
    const entries = reviewHeatmapEntriesFromStats([
      statDay("2026-01-04", 4, 0, "dev-a"),
      statDay("2026-01-04", 1, 0, "dev-b"),
      statDay("2026-01-05", 2, 1),
      statDay("2026-01-06", 1, 1),
    ]);
    expect(entries).toEqual([
      { date: "2026-01-04", count: 5, level: 3 },
      { date: "2026-01-05", count: 1, level: 1 },
    ]);
    // Ninguna entrada contiene identidad de tarjeta ni ring.
    expect(entries.every((e) => !("cardId" in e) && !("pageId" in e))).toBe(true);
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
});
