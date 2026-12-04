import { describe, expect, it } from "vitest";
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import { buildFocusAnalytics } from "./focus-analytics";

function entry(date: string, hour: number, minutes: number, _id = `${date}-${hour}`): FocusStatsDay {
  const hours = Array.from({ length: 24 }, () => 0);
  hours[hour] = minutes * 60;
  return {
    date,
    deviceId: "dev-a",
    focusSeconds: minutes * 60,
    completedSessions: 1,
    hours,
  };
}

const now = new Date(2026, 10, 28, 12); // sábado

describe("buildFocusAnalytics", () => {
  it("acumula minutos por día, semana, mes y año", () => {
    const entries = [
      entry("2026-11-23", 9, 25), // lunes de esta semana
      entry("2026-11-28", 10, 50), // hoy
      entry("2026-10-15", 9, 30), // mes anterior
      entry("2025-12-15", 9, 15), // año anterior
    ];
    const stats = buildFocusAnalytics(entries, now);

    expect(stats.sessions).toBe(4);
    expect(stats.totalSeconds).toBe(120 * 60);
    expect(stats.minutesToday).toBe(50);
    expect(stats.minutesThisWeek).toBe(75);
    expect(stats.minutesThisMonth).toBe(75);
    expect(stats.minutesThisYear).toBe(105);
  });

  it("elige hora y día con más minutos", () => {
    const entries = [
      entry("2026-11-02", 9, 25),
      entry("2026-11-09", 9, 25),
      entry("2026-11-03", 18, 10),
    ];
    const stats = buildFocusAnalytics(entries, now);
    expect(stats.peakHour).toBe(9);
    expect(stats.busiestWeekday).toBe(1); // lunes
  });

  it("calcula la racha actual hasta hoy o ayer", () => {
    const stats = buildFocusAnalytics([
      entry("2026-11-26", 9, 25),
      entry("2026-11-27", 9, 25),
      entry("2026-11-28", 9, 25),
    ], now);
    expect(stats.currentStreak).toBe(3);
  });

  it("devuelve ceros cuando no hay enfoques", () => {
    expect(buildFocusAnalytics([], now)).toMatchObject({
      totalSeconds: 0,
      sessions: 0,
      minutesToday: 0,
      minutesThisWeek: 0,
      minutesThisMonth: 0,
      minutesThisYear: 0,
      peakHour: null,
      busiestWeekday: null,
      currentStreak: 0,
    });
  });
});
