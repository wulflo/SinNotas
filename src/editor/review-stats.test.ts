import { describe, expect, it } from "vitest";
import {
  REVIEW_STATS_HEADER,
  filterReviewStatsScope,
  incrementReviewStats,
  mergeReviewStats,
  netReviewStats,
  parseReviewStats,
  serializeReviewStats,
  type ReviewStatsFile,
} from "./review-stats";

const DATE = "2026-12-03";

function emptyStats(): ReviewStatsFile {
  return { version: 1, days: [] };
}

function add(
  stats: ReviewStatsFile,
  hour: number,
  kind: "applied" | "undone" = "applied",
  deviceId = "dev-a",
  date = DATE
): ReviewStatsFile {
  return incrementReviewStats(stats, { date, deviceId, hour, kind });
}

function bins(overrides: Record<number, [number, number]> = {}): string {
  return Array.from({ length: 24 }, (_, hour) => {
    const [applied, undone] = overrides[hour] ?? [0, 0];
    return `${hour}/${applied}/${undone}`;
  }).join(",");
}

describe("review-stats", () => {
  it("acepta un archivo vacío o solo con cabecera", () => {
    expect(parseReviewStats("")).toEqual({ ok: true, stats: emptyStats() });
    expect(parseReviewStats(REVIEW_STATS_HEADER)).toEqual({ ok: true, stats: emptyStats() });
  });

  it("parsea fecha, dispositivo, totales y 24 bins horarios", () => {
    const raw = `${REVIEW_STATS_HEADER}\n${DATE}|dev-a|5|2|${bins({
      8: [2, 0],
      9: [0, 1],
      10: [3, 1],
    })}\n`;
    const result = parseReviewStats(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.days).toHaveLength(1);
    expect(result.stats.days[0]).toMatchObject({
      date: DATE,
      deviceId: "dev-a",
      applied: 5,
      undone: 2,
    });
    expect(result.stats.days[0].hours[8]).toEqual({ applied: 2, undone: 0 });
    expect(result.stats.days[0].hours[9]).toEqual({ applied: 0, undone: 1 });
    expect(result.stats.days[0].hours).toHaveLength(24);
  });

  it("serializa y vuelve a parsear sin perder datos", () => {
    const stats = add(add(add(emptyStats(), 8), 8), 9, "undone");
    const raw = serializeReviewStats(stats);
    const parsed = parseReviewStats(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(serializeReviewStats(parsed.stats)).toBe(raw);
  });

  it("incrementa aplicados y deshechos por hora sin decrementar", () => {
    let stats = add(emptyStats(), 8);
    stats = add(stats, 8);
    stats = add(stats, 9, "undone");
    expect(stats.days[0].hours[8]).toEqual({ applied: 2, undone: 0 });
    expect(stats.days[0].hours[9]).toEqual({ applied: 0, undone: 1 });
    expect(stats.days[0].applied).toBe(2);
    expect(stats.days[0].undone).toBe(1);
  });

  it("el neto compensa deshechos globalmente y nunca baja de cero", () => {
    let stats = add(emptyStats(), 8);
    stats = add(stats, 8);
    stats = add(stats, 8, "undone");
    expect(netReviewStats(stats)).toBe(1);

    const onlyUndone = add(emptyStats(), 9, "undone");
    expect(netReviewStats(onlyUndone)).toBe(0);

    // undone-target=a: applied en mes pasado y undone en el actual, cada uno
    // en una hora distinta; el neto global sigue siendo correcto.
    const pastApplied = add(emptyStats(), 8);
    const currentUndone = add(emptyStats(), 9, "undone");
    expect(netReviewStats(mergeReviewStats(pastApplied, currentUndone))).toBe(0);
  });

  it("el merge es idempotente", () => {
    const stats = add(add(emptyStats(), 8), 9);
    expect(serializeReviewStats(mergeReviewStats(stats, stats))).toBe(
      serializeReviewStats(stats)
    );
  });

  it("el merge conserva dos dispositivos y toma el máximo por hora", () => {
    const deviceA = add(emptyStats(), 8);
    const deviceB = add(emptyStats(), 8, "applied", "dev-b");
    const merged = mergeReviewStats(deviceA, deviceB);
    expect(merged.days).toHaveLength(2);

    let higher = add(emptyStats(), 8);
    higher = add(higher, 8);
    higher = add(higher, 8);
    const max = mergeReviewStats(deviceA, higher);
    expect(max.days[0].hours[8].applied).toBe(3);
  });

  it("filtra por ámbito previous/current/all conservando lo que sobrevive", () => {
    const stats = mergeReviewStats(
      add(emptyStats(), 8, "applied", "dev-a", "2024-12-31"),
      add(emptyStats(), 8, "applied", "dev-a", "2025-06-01"),
      add(emptyStats(), 8, "applied", "dev-a", "2026-01-01")
    );
    expect(filterReviewStatsScope(stats, "all", 2026).days).toEqual([]);
    expect(filterReviewStatsScope(stats, "current", 2026).days.map((day) => day.date)).toEqual([
      "2024-12-31",
      "2025-06-01",
    ]);
    expect(filterReviewStatsScope(stats, "previous", 2026).days.map((day) => day.date)).toEqual([
      "2026-01-01",
    ]);
  });

  it("rechaza cabecera incorrecta, línea inválida y totales que no cuadran", () => {
    expect(parseReviewStats("otra cosa").ok).toBe(false);
    expect(
      parseReviewStats(`${REVIEW_STATS_HEADER}\n${DATE}|dev-a|1|0|0/0/0`).ok
    ).toBe(false);
    const mismatched = `${REVIEW_STATS_HEADER}\n${DATE}|dev-a|2|0|${bins({ 8: [1, 0] })}\n`;
    expect(parseReviewStats(mismatched).ok).toBe(false);
  });

  it("no admite identidad de tarjeta en el contrato", () => {
    const stats = add(emptyStats(), 8);
    const raw = serializeReviewStats(stats);
    expect(raw).not.toContain("cardId");
    expect(raw).not.toContain("pageId");
    expect(raw).not.toContain("blockId");
  });
});
