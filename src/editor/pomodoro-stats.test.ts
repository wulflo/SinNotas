import { describe, expect, it } from "vitest";
import {
  FOCUS_STATS_HEADER,
  filterFocusStatsScope,
  incrementFocusStats,
  mergeFocusStats,
  parseFocusStats,
  serializeFocusStats,
  type FocusStatsFile,
} from "./pomodoro-stats";

const DATE = "2026-12-03";

function emptyStats(): FocusStatsFile {
  return { version: 1, days: [] };
}

function add(
  stats: FocusStatsFile,
  hour: number,
  seconds: number,
  completedSession = false,
  deviceId = "dev-a",
  date = DATE
): FocusStatsFile {
  return incrementFocusStats(stats, {
    date,
    deviceId,
    hour,
    seconds,
    completedSession,
  });
}

function bins(overrides: Record<number, number> = {}): string {
  return Array.from({ length: 24 }, (_, hour) => `${hour}/${overrides[hour] ?? 0}`).join(",");
}

describe("pomodoro-stats", () => {
  it("acepta un archivo vacío o solo con cabecera", () => {
    expect(parseFocusStats("")).toEqual({ ok: true, stats: emptyStats() });
    expect(parseFocusStats(FOCUS_STATS_HEADER)).toEqual({ ok: true, stats: emptyStats() });
  });

  it("parsea segundos, sesiones y 24 bins horarios", () => {
    const raw = `${FOCUS_STATS_HEADER}\n${DATE}|dev-a|5400|3|${bins({
      8: 600,
      9: 4800,
    })}\n`;
    const result = parseFocusStats(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.days[0]).toMatchObject({
      date: DATE,
      deviceId: "dev-a",
      focusSeconds: 5400,
      completedSessions: 3,
    });
    expect(result.stats.days[0].hours[8]).toBe(600);
    expect(result.stats.days[0].hours[9]).toBe(4800);
    expect(result.stats.days[0].hours).toHaveLength(24);
  });

  it("serializa y vuelve a parsear sin perder datos", () => {
    const stats = add(add(emptyStats(), 8, 600, true), 9, 1200);
    const raw = serializeFocusStats(stats);
    const parsed = parseFocusStats(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(serializeFocusStats(parsed.stats)).toBe(raw);
  });

  it("incrementa segundos y sesiones completadas", () => {
    let stats = add(emptyStats(), 8, 600, true);
    stats = add(stats, 8, 300);
    expect(stats.days[0].hours[8]).toBe(900);
    expect(stats.days[0].focusSeconds).toBe(900);
    expect(stats.days[0].completedSessions).toBe(1);
  });

  it("el merge es idempotente y toma el máximo por hora", () => {
    const stats = add(emptyStats(), 8, 600, true);
    expect(serializeFocusStats(mergeFocusStats(stats, stats))).toBe(
      serializeFocusStats(stats)
    );

    const higher = add(emptyStats(), 8, 1200, true);
    const merged = mergeFocusStats(stats, higher);
    expect(merged.days[0].hours[8]).toBe(1200);
    expect(merged.days[0].completedSessions).toBe(1);
  });

  it("conserva dos dispositivos", () => {
    const merged = mergeFocusStats(
      add(emptyStats(), 8, 600, false, "dev-a"),
      add(emptyStats(), 8, 900, false, "dev-b")
    );
    expect(merged.days.map((day) => day.deviceId)).toEqual(["dev-a", "dev-b"]);
  });

  it("filtra por ámbito previous/current/all conservando lo que sobrevive", () => {
    const stats = mergeFocusStats(
      add(emptyStats(), 8, 600, false, "dev-a", "2024-12-31"),
      add(emptyStats(), 8, 600, false, "dev-a", "2025-06-01"),
      add(emptyStats(), 8, 600, false, "dev-a", "2026-01-01")
    );
    expect(filterFocusStatsScope(stats, "all", 2026).days).toEqual([]);
    expect(filterFocusStatsScope(stats, "current", 2026).days.map((day) => day.date)).toEqual([
      "2024-12-31",
      "2025-06-01",
    ]);
    expect(filterFocusStatsScope(stats, "previous", 2026).days.map((day) => day.date)).toEqual([
      "2026-01-01",
    ]);
  });

  it("rechaza cabecera incorrecta, línea inválida y totales que no cuadran", () => {
    expect(parseFocusStats("otra cosa").ok).toBe(false);
    expect(parseFocusStats(`${FOCUS_STATS_HEADER}\n${DATE}|dev-a|1|0|0/0`).ok).toBe(false);
    const mismatched = `${FOCUS_STATS_HEADER}\n${DATE}|dev-a|900|0|${bins({ 8: 600 })}\n`;
    expect(parseFocusStats(mismatched).ok).toBe(false);
  });
});
