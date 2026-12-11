// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  DAILY_LIMITS_STORAGE_KEY,
  deckDailyLimits,
  normalizeDailyLimits,
  readDailyLimits,
  unlimitedDailyLimits,
  writeDailyLimits,
} from "./flashcard-limits";

describe("flashcard-limits", () => {
  beforeEach(() => localStorage.clear());

  it("normaliza valores fuera de rango o corruptos a 0..9999 enteros", () => {
    expect(normalizeDailyLimits({ newPerDay: -5, reviewsPerDay: 12.6 })).toEqual({
      newPerDay: 0,
      reviewsPerDay: 13,
    });
    expect(normalizeDailyLimits({ newPerDay: 999999 })).toEqual({
      newPerDay: 9999,
      reviewsPerDay: 0,
    });
    expect(normalizeDailyLimits("basura")).toEqual(unlimitedDailyLimits());
    expect(normalizeDailyLimits(null)).toEqual(unlimitedDailyLimits());
  });

  it("persiste los límites globales del dispositivo", () => {
    expect(readDailyLimits()).toEqual(unlimitedDailyLimits());
    writeDailyLimits({ newPerDay: 20, reviewsPerDay: 200 });
    expect(readDailyLimits()).toEqual({ newPerDay: 20, reviewsPerDay: 200 });
    expect(localStorage.getItem(DAILY_LIMITS_STORAGE_KEY)).toContain("20");
  });

  it("el mazo manda sobre el global y sin límites propios hereda", () => {
    const global = { newPerDay: 5, reviewsPerDay: 50 };
    expect(deckDailyLimits({ limits: { newPerDay: 1 } }, global)).toEqual({
      newPerDay: 1,
      reviewsPerDay: 0,
    });
    expect(deckDailyLimits({}, global)).toEqual(global);
    expect(deckDailyLimits(null, global)).toEqual(global);
  });
});
