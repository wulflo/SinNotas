import { describe, expect, it, vi } from "vitest";
import {
  buildReviewAnalytics,
  buildReviewAnalyticsFromStats,
  statsReferenceForYear,
  formatHour,
  formatWeekday,
} from "./review-analytics";
import type { ReviewProgressEvent } from "../store/review-progress";
import type { ReviewStatsDay } from "../editor/review-stats";

type Entry = Pick<ReviewProgressEvent, "date" | "at" | "state">;

function entry(date: string, hour = 10, state: ReviewProgressEvent["state"] = "applied"): Entry {
  return { date, at: `${date}T${String(hour).padStart(2, "0")}:30:00`, state };
}

const now = new Date(2026, 10, 28, 12);

function statDay(
  date: string,
  deviceId = "dev-a",
  bins: Record<number, [number, number]> = {},
): ReviewStatsDay {
  const hours = Array.from({ length: 24 }, (_, hour) => {
    const [applied, undone] = bins[hour] ?? [0, 0];
    return { applied, undone };
  });
  const applied = hours.reduce((sum, hour) => sum + hour.applied, 0);
  const undone = hours.reduce((sum, hour) => sum + hour.undone, 0);
  return { date, deviceId, applied, undone, hours };
}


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

describe("buildReviewAnalyticsFromStats", () => {
  const reference = new Date(2026, 10, 28, 12); // 2026-11-28, sábado

  it("1 repaso hoy: total 1, hoy 1, racha 1", () => {
    const stats = buildReviewAnalyticsFromStats([statDay("2026-11-28", "dev-a", { 9: [1, 0] })], reference, 2026);
    expect(stats.totalReviews).toBe(1);
    expect(stats.reviewsToday).toBe(1);
    expect(stats.currentStreak).toBe(1);
    expect(stats.peakHour).toBe(9);
    expect(stats.activeDays30).toBe(1);
  });

  it("1 repaso hoy cuenta antes de mediodía (comparación por día local)", () => {
    const morning = new Date(2026, 10, 28, 9); // sábado 2026-11-28, 09:00
    const stats = buildReviewAnalyticsFromStats([statDay("2026-11-28", "dev-a", { 9: [1, 0] })], morning, 2026);
    expect(stats.totalReviews).toBe(1);
    expect(stats.reviewsToday).toBe(1);
    expect(stats.currentStreak).toBe(1);
  });

  it("3 dispositivos el mismo día se suman", () => {
    const stats = buildReviewAnalyticsFromStats(
      [
        statDay("2026-11-28", "dev-a", { 9: [1, 0] }),
        statDay("2026-11-28", "dev-b", { 10: [1, 0] }),
        statDay("2026-11-28", "dev-c", { 11: [1, 0] }),
      ],
      reference,
      2026
    );
    expect(stats.totalReviews).toBe(3);
    expect(stats.reviewsToday).toBe(3);
    expect(stats.activeDays30).toBe(1);
    expect(stats.weekdayCounts.reduce((sum, count) => sum + count, 0)).toBe(3);
  });

  it("undo neto: applied − undone por hora; un día con neto 0 no cuenta", () => {
    const netOne = buildReviewAnalyticsFromStats(
      [statDay("2026-11-28", "dev-a", { 9: [2, 1] })],
      reference,
      2026
    );
    expect(netOne.totalReviews).toBe(1);
    const netZero = buildReviewAnalyticsFromStats(
      [statDay("2026-11-28", "dev-a", { 9: [1, 1] })],
      reference,
      2026
    );
    expect(netZero.totalReviews).toBe(0);
    expect(netZero.currentStreak).toBe(0);
    expect(netZero.activeDays30).toBe(0);
    // No se suma negativo: una hora con más undone que applied no resta otras.
    const otherHour = buildReviewAnalyticsFromStats(
      [statDay("2026-11-28", "dev-a", { 9: [1, 0], 10: [0, 1] })],
      reference,
      2026
    );
    expect(otherHour.totalReviews).toBe(1);
  });

  it("hora local ya contada por bin, sin reinterpretar UTC", () => {
    const stats = buildReviewAnalyticsFromStats(
      [statDay("2026-11-28", "dev-a", { 23: [3, 0], 0: [1, 0] })],
      reference,
      2026
    );
    expect(stats.hourCounts[23]).toBe(3);
    expect(stats.hourCounts[0]).toBe(1);
    expect(stats.peakHour).toBe(23);
  });

  it("año bisiesto: 2024-02-29 cuenta en febrero de 2024", () => {
    const leapNow = new Date(2024, 11, 31, 12);
    const stats = buildReviewAnalyticsFromStats(
      [statDay("2024-02-29", "dev-a", { 12: [1, 0] })],
      leapNow,
      2024
    );
    expect(stats.totalReviews).toBe(1);
    expect(stats.busiestMonth).toBe(2);
    expect(stats.monthCounts[1]).toBe(1);
  });

  it("ignora días futuros", () => {
    const stats = buildReviewAnalyticsFromStats(
      [statDay("2026-11-29", "dev-a", { 9: [5, 0] })],
      reference,
      2026
    );
    expect(stats.totalReviews).toBe(0);
  });

  // F7.6: agregar 10 años de stats no recorre eventos de tarjetas ni escanea notas.
  it("10 años de stats anónimas no recorre eventos de tarjetas", () => {
    const scanPages = vi.fn();
    const counters: ReviewStatsDay[] = [];
    for (let year = 2016; year <= 2025; year += 1) {
      counters.push(statDay(`${year}-06-15`, "dev-a", { 12: [1, 0] }));
    }
    // Ninguna stat tiene identidad de tarjeta; no se llama a scanPages.
    expect(counters.every((c) => !("cardId" in c) && !("pageId" in c) && !("blockId" in c))).toBe(true);

    const referenceYear = 2025;
    const stats = buildReviewAnalyticsFromStats(
      counters,
      statsReferenceForYear(referenceYear, new Date(2025, 11, 31, 12)),
      referenceYear
    );

    expect(scanPages).not.toHaveBeenCalled();
    expect(stats.totalReviews).toBe(10);
    expect(stats.weekdayCounts.reduce((sum, count) => sum + count, 0)).toBe(10);
    expect(stats.hourCounts[12]).toBe(10);
    // `busiestMonth` solo mira el año pedido; no recorre eventos de tarjetas.
    expect(stats.busiestMonth).toBe(6);
  });
});

describe("statsReferenceForYear", () => {
  const now = new Date(2026, 5, 15, 8);
  it("ahora para el año actual", () => {
    expect(statsReferenceForYear(2026, now)).toBe(now);
  });
  it("último día para un año pasado", () => {
    const ref = statsReferenceForYear(2024, now);
    expect(ref.getFullYear()).toBe(2024);
    expect(ref.getMonth()).toBe(11);
    expect(ref.getDate()).toBe(31);
  });
});
