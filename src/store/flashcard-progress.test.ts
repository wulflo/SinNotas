import { describe, expect, it } from "vitest";
import {
  defaultFlashcardProgressStats,
  normalizeFlashcardProgressStats,
} from "./flashcard-progress";

describe("progreso de repaso", () => {
  it("sin datos devuelve el estado inicial del día", () => {
    expect(defaultFlashcardProgressStats("2026-12-14")).toEqual({
      date: "2026-12-14",
      reviewsToday: 0,
      totalReviews: 0,
      focusSeconds: 0,
      totalFocusSeconds: 0,
    });
    for (const value of [null, undefined, "x", [], 3]) {
      expect(normalizeFlashcardProgressStats(value, "2026-12-14")).toEqual(
        defaultFlashcardProgressStats("2026-12-14")
      );
    }
  });

  it("conserva valores válidos y descarta negativos o no enteros", () => {
    expect(
      normalizeFlashcardProgressStats(
        {
          date: "2026-12-01",
          reviewsToday: 4,
          totalReviews: 120,
          focusSeconds: -3,
          totalFocusSeconds: 1.5,
        },
        "2026-12-14"
      )
    ).toEqual({
      date: "2026-12-01",
      reviewsToday: 4,
      totalReviews: 120,
      focusSeconds: 0,
      totalFocusSeconds: 0,
    });
  });
});
