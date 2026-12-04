import { describe, expect, it } from "vitest";
import {
  getFocusMonthPath,
  getReviewMonthPath,
  parseFocusMonthly,
  serializeFocusMonthly,
  parseReviewMonthly,
  serializeReviewMonthly,
  filterDaysByMonth,
  monthKeyOf,
} from "./monthly-stats";
import type { FocusStatsDay } from "./pomodoro-stats";
import type { ReviewStatsDay } from "./review-stats";

const hours24 = (n = 0) => Array.from({ length: 24 }, () => n);

describe("monthly-stats", () => {
  it("paths mensuales correctas", () => {
    expect(getFocusMonthPath(2026, 1)).toBe(".sinnotas/progress/focus/2026/01.txt");
    expect(getFocusMonthPath(2026, 12)).toBe(".sinnotas/progress/focus/2026/12.txt");
    expect(getReviewMonthPath(2027, 3)).toBe(".sinnotas/progress/reviews/2027/03.txt");
  });

  it("parse/serialize focus roundtrip (mismo formato que plano)", () => {
    const day: FocusStatsDay = { date: "2026-01-15", deviceId: "dev-a", focusSeconds: 24, completedSessions: 1, hours: hours24(1) };
    const serialized = serializeFocusMonthly({ version: 1, days: [day] });
    expect(serialized.startsWith("SINNOTAS-FOCUS-STATS:v1")).toBe(true);
    const parsed = parseFocusMonthly(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.stats.days).toHaveLength(1);
  });

  it("header-only monthly válido", () => {
    const f = parseFocusMonthly("SINNOTAS-FOCUS-STATS:v1\n");
    expect(f.ok).toBe(true);
    const r = parseReviewMonthly("SINNOTAS-REVIEW-STATS:v1\n");
    expect(r.ok).toBe(true);
  });

  it("parse review monthly roundtrip", () => {
    const hours = Array.from({ length: 24 }, () => ({ applied: 0, undone: 0 }));
    const day: ReviewStatsDay = { date: "2026-02-10", deviceId: "dev-a", applied: 0, undone: 0, hours };
    const serialized = serializeReviewMonthly({ version: 1, days: [day] });
    expect(serialized.startsWith("SINNOTAS-REVIEW-STATS:v1")).toBe(true);
    const parsed = parseReviewMonthly(serialized);
    expect(parsed.ok).toBe(true);
  });

  it("filterDaysByMonth + monthKeyOf", () => {
    const days = [{ date: "2026-01-01" }, { date: "2026-02-01" }, { date: "2026-01-20" }];
    expect(filterDaysByMonth(days, "2026-01")).toHaveLength(2);
    expect(monthKeyOf("2026-01-15")).toBe("2026-01");
  });

  it("sin fs/require/Tauri en módulo", async () => {
    const src = await import("node:fs").then((m) => m.readFileSync(new URL("./monthly-stats.ts", import.meta.url), "utf-8"));
    expect(src).not.toMatch(/require\(['"]fs/);
    expect(src).not.toMatch(/from ['"]fs/);
  });
});
