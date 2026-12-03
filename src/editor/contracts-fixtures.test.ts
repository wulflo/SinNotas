import { describe, expect, it } from "vitest";
import focusStatsRaw from "./__fixtures__/focus-stats.txt?raw";
import pomodoroStateRaw from "./__fixtures__/pomodoro-state.txt?raw";
import reviewRingRaw from "./__fixtures__/review-ring.txt?raw";
import reviewStatsRaw from "./__fixtures__/review-stats.txt?raw";
import { parseFocusStats } from "./pomodoro-stats";
import { parsePomodoroState } from "./pomodoro-state";
import { parseReviewRing } from "./review-ring";
import { parseReviewStats } from "./review-stats";

/**
 * Los mismos fixtures que leen los tests de Rust (`include_str!`). Si uno de
 * los dos lados cambia el formato, este test y `cargo test` fallan juntos.
 */
describe("fixtures compartidos TS/Rust", () => {
  it("review-stats conserva 24 bins y dos dispositivos", () => {
    const result = parseReviewStats(reviewStatsRaw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.days.map((day) => day.deviceId)).toEqual([
      "dev-fixture-a",
      "dev-fixture-b",
    ]);
    expect(result.stats.days[0].hours[8]).toEqual({ applied: 2, undone: 0 });
    expect(result.stats.days[1].hours[23]).toEqual({ applied: 1, undone: 1 });
  });

  it("review-ring conserva snapshots y estados", () => {
    const result = parseReviewRing(reviewRingRaw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ring.events.map((event) => event.id)).toEqual(["fixture-1", "fixture-2"]);
    expect(result.ring.events[0].after.stability).toBe(1.5);
    expect(result.ring.events[1].state).toBe("undone");
  });

  it("focus-stats cuadra segundos y sesiones", () => {
    const result = parseFocusStats(focusStatsRaw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.stats.days).toHaveLength(1);
    expect(result.stats.days[0].focusSeconds).toBe(5400);
    expect(result.stats.days[0].completedSessions).toBe(3);
    expect(result.stats.days[0].hours[8]).toBe(600);
    expect(result.stats.days[0].hours[9]).toBe(4800);
  });

  it("pomodoro-state es running y no se normaliza con su propio heartbeat", () => {
    const result = parsePomodoroState(
      pomodoroStateRaw,
      Date.parse("2026-12-03T18:04:12.000Z")
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.status).toBe("running");
    expect(result.state.phase).toBe("focus");
    expect(result.state.durationSeconds).toBe(1500);
    expect(result.state.remainingSeconds).toBe(1250);
  });
});
