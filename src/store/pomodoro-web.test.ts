// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyPomodoroState,
  serializePomodoroState,
  type PomodoroState,
} from "../editor/pomodoro-state";
import { incrementFocusStats, serializeFocusStats } from "../editor/pomodoro-stats";
import {
  clearFocusScopeWeb,
  clearPomodoroStateWeb,
  loadFocusStatsWeb,
  loadPomodoroStateWeb,
  saveFocusStatsWeb,
  savePomodoroStateWeb,
  webFocusStatsKey,
  webPomodoroStateKey,
} from "./pomodoro-web";

const ROOT = "/vault/demo";

function running(updatedAt: string, remainingSeconds = 1250): PomodoroState {
  return {
    ...emptyPomodoroState(),
    updatedAt,
    deviceId: "dev-a",
    ownerDeviceId: "dev-a",
    status: "running",
    startedAt: "2026-12-03T18:00:00.000Z",
    durationSeconds: 1500,
    remainingSeconds,
    sessionIndex: 4,
    heartbeatAt: updatedAt,
  };
}

describe("espejo web del Pomodoro", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda y lee el estado con el mismo texto plano", () => {
    const state = running(new Date().toISOString());
    savePomodoroStateWeb(ROOT, state);
    expect(localStorage.getItem(webPomodoroStateKey(ROOT))).toBe(serializePomodoroState(state));
    expect(loadPomodoroStateWeb(ROOT)).toEqual(state);
  });

  it("el estado usa último escritor y no mezcla campos", () => {
    const older = running("2026-12-03T18:00:00.000Z");
    const newer = running("2026-12-03T18:10:00.000Z", 900);
    savePomodoroStateWeb(ROOT, older);
    expect(savePomodoroStateWeb(ROOT, newer)).toEqual(newer);
    expect(loadPomodoroStateWeb(ROOT)).toEqual(newer);
  });

  it("no reescribe un estado corrupto", () => {
    const key = webPomodoroStateKey(ROOT);
    localStorage.setItem(key, "basura");
    expect(() => loadPomodoroStateWeb(ROOT)).toThrow();
    expect(localStorage.getItem(key)).toBe("basura");
  });

  it("mezcla estadísticas por máximo y filtra ámbitos", () => {
    const first = incrementFocusStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 8, seconds: 600 }
    );
    saveFocusStatsWeb(ROOT, first);
    expect(localStorage.getItem(webFocusStatsKey(ROOT))).toBe(serializeFocusStats(first));

    const higher = incrementFocusStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 8, seconds: 1200 }
    );
    saveFocusStatsWeb(ROOT, higher);
    expect(loadFocusStatsWeb(ROOT).days[0].hours[8]).toBe(1200);
  });

  it("borra solo el ámbito pedido", () => {
    saveFocusStatsWeb(ROOT, {
      version: 1,
      days: [
        { date: "2025-06-01", deviceId: "dev-a", focusSeconds: 600, completedSessions: 1, hours: [600, ...Array(23).fill(0)] },
        { date: "2026-12-03", deviceId: "dev-a", focusSeconds: 900, completedSessions: 1, hours: [900, ...Array(23).fill(0)] },
      ],
    });
    clearFocusScopeWeb(ROOT, "previous", 2026);
    expect(loadFocusStatsWeb(ROOT).days.map((day) => day.date)).toEqual(["2026-12-03"]);
  });

  it("borra el estado compartido", () => {
    savePomodoroStateWeb(ROOT, running(new Date().toISOString()));
    clearPomodoroStateWeb(ROOT);
    expect(localStorage.getItem(webPomodoroStateKey(ROOT))).toBeNull();
    expect(loadPomodoroStateWeb(ROOT)).toEqual(emptyPomodoroState());
  });
});
