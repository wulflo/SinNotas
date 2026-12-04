// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: invokeMock,
  isTauri: () => true,
}));

import { emptyPomodoroState, serializePomodoroState } from "../editor/pomodoro-state";
import { serializeReviewStats } from "../editor/review-stats";
import { ReviewStatsRepository } from "./review-progress";
import { PomodoroStore } from "./pomodoro";

const REVIEW_HEADER = "SINNOTAS-REVIEW-STATS:v1\n";
const FOCUS_HEADER = "SINNOTAS-FOCUS-STATS:v1\n";

describe("fuente mensual en Tauri", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockImplementation((name: string, args?: { contents?: string }) => {
      switch (name) {
        case "read_review_stats":
          return Promise.resolve(null);
        case "read_focus_stats":
          return Promise.resolve(null);
        case "read_review_ring":
          return Promise.resolve(null);
        case "read_pomodoro_state":
          return Promise.resolve(null);
        case "write_review_stats":
          return Promise.resolve(REVIEW_HEADER);
        case "write_focus_stats":
          return Promise.resolve(FOCUS_HEADER);
        case "write_review_ring":
          return Promise.resolve("SINNOTAS-REVIEW-RING:v1\n");
        case "write_pomodoro_state":
          return Promise.resolve(args?.contents ?? serializePomodoroState(emptyPomodoroState()));
        default:
          return Promise.resolve(null);
      }
    });
  });

  it("saveStats envía el mes actual y nunca el espejo mensual", async () => {
    const repo = new ReviewStatsRepository();
    const at = new Date(2025, 10, 3, 9, 0, 0);
    await repo.saveStats({ version: 1, days: [] }, at);
    expect(invokeMock).toHaveBeenCalledWith("write_review_stats", {
      contents: serializeReviewStats({ version: 1, days: [] }),
      year: 2025,
      month: 11,
    });
    expect(invokeMock.mock.calls.map((call) => call[0])).not.toContain(
      "save_review_stats_monthly"
    );
  });

  it("clearStats borra meses por ámbito sin reescribirlos ni tocar el ring", async () => {
    const repo = new ReviewStatsRepository();
    await repo.clearStats("previous", 2026);
    expect(invokeMock).toHaveBeenCalledWith("clear_review_stats_scope", {
      scope: "previous",
      year: 2026,
    });
    expect(invokeMock.mock.calls.map((call) => call[0])).not.toContain("write_review_ring");
  });

  it("recordFocus escribe solo el mes actual y no usa el espejo", async () => {
    const store = new PomodoroStore(null, "dev-a");
    await store.startPomodoro("focus", 1500, new Date(2026, 11, 3, 9, 0, 0));
    invokeMock.mockClear();
    await store.recordFocus(600, new Date(2026, 11, 3, 9, 30, 0));
    expect(invokeMock).toHaveBeenCalledWith("write_focus_stats", {
      contents: expect.stringContaining("SINNOTAS-FOCUS-STATS:v1"),
      year: 2026,
      month: 12,
    });
    expect(invokeMock.mock.calls.map((call) => call[0])).not.toContain(
      "save_focus_stats_monthly"
    );
  });
});
