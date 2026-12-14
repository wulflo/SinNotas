// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyPomodoroState,
  parsePomodoroState,
  serializePomodoroState,
  type PomodoroState,
} from "../editor/pomodoro-state";
import { incrementFocusStats, parseFocusStats, serializeFocusStats } from "../editor/pomodoro-stats";
import {
  FocusCommitTracker,
  FOCUS_SAVE_MODE_STORAGE_KEY,
  normalizeFocusSaveMode,
  readFocusSaveMode,
} from "./pomodoro";
import {
  clearFocusScopeWeb,
  clearPomodoroStateWeb,
  loadFocusStatsWeb,
  loadPomodoroStateWeb,
  saveFocusStatsWeb,
  savePomodoroStateWeb,
  webFocusStatsMonthlyKey,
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
    // Marca de tiempo reciente: un `running` con heartbeat viejo se normaliza
    // a idle al leerlo y el test dejaría de comprobar el último escritor.
    const now = Date.now();
    const older = running(new Date(now - 10 * 60_000).toISOString());
    const newer = running(new Date(now).toISOString(), 900);
    savePomodoroStateWeb(ROOT, older);
    expect(savePomodoroStateWeb(ROOT, newer)).toEqual(newer);
    expect(loadPomodoroStateWeb(ROOT)).toEqual(newer);
  });

  it("ignora un estado corrupto sin bloquear el Pomodoro", () => {
    const key = webPomodoroStateKey(ROOT);
    localStorage.setItem(key, "basura");
    expect(loadPomodoroStateWeb(ROOT)).toEqual(emptyPomodoroState());
    // El texto original se conserva hasta que se guarde algo nuevo.
    expect(localStorage.getItem(key)).toBe("basura");
    const state = running(new Date().toISOString());
    expect(savePomodoroStateWeb(ROOT, state)).toEqual(state);
    expect(localStorage.getItem(key)).toBe(serializePomodoroState(state));
  });

  it("repara un paused sin startedAt antes de escribirlo", () => {
    const broken: PomodoroState = {
      ...running(new Date().toISOString()),
      status: "paused",
      startedAt: "",
      remainingSeconds: 99_999,
    };
    const saved = savePomodoroStateWeb(ROOT, broken);
    expect(saved.startedAt).not.toBe("");
    expect(saved.remainingSeconds).toBe(saved.durationSeconds);
    const stored = localStorage.getItem(webPomodoroStateKey(ROOT)) ?? "";
    expect(parsePomodoroState(stored).ok).toBe(true);
  });

  it("lee todos los meses y no reescribe el pasado", () => {
    const past = incrementFocusStats(
      { version: 1, days: [] },
      { date: "2025-06-01", deviceId: "dev-a", hour: 8, seconds: 600 }
    );
    saveFocusStatsWeb(ROOT, past, 2025, 6);
    const present = incrementFocusStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 9, seconds: 900 }
    );
    saveFocusStatsWeb(ROOT, present, 2026, 12);
    expect(loadFocusStatsWeb(ROOT).days.map((day) => day.date)).toEqual([
      "2025-06-01",
      "2026-12-03",
    ]);
    expect(localStorage.getItem(webFocusStatsMonthlyKey(ROOT, 2025, 6))).toBe(
      serializeFocusStats(past)
    );
  });

  it("borra solo el ámbito pedido", () => {
    saveFocusStatsWeb(
      ROOT,
      {
        version: 1,
        days: [
          { date: "2025-06-01", deviceId: "dev-a", focusSeconds: 600, completedSessions: 1, hours: [600, ...Array(23).fill(0)] },
        ],
      },
      2025,
      6
    );
    saveFocusStatsWeb(
      ROOT,
      {
        version: 1,
        days: [
          { date: "2026-12-03", deviceId: "dev-a", focusSeconds: 900, completedSessions: 1, hours: [900, ...Array(23).fill(0)] },
        ],
      },
      2026,
      12
    );
    clearFocusScopeWeb(ROOT, "previous", 2026);
    expect(loadFocusStatsWeb(ROOT).days.map((day) => day.date)).toEqual(["2026-12-03"]);
  });

  it("borra el estado compartido", () => {
    savePomodoroStateWeb(ROOT, running(new Date().toISOString()));
    clearPomodoroStateWeb(ROOT);
    expect(localStorage.getItem(webPomodoroStateKey(ROOT))).toBeNull();
    expect(loadPomodoroStateWeb(ROOT)).toEqual(emptyPomodoroState());
  });
})

describe("F10: guardado de foco sobre el espejo localStorage", () => {
  const YEAR = 2026;
  const MONTH = 12;

  beforeEach(() => {
    localStorage.clear();
  });

  function apply(
    tracker: FocusCommitTracker,
    action: "pause" | "complete",
    seconds: number
  ): void {
    tracker.add(seconds);
    const toWrite = action === "pause" ? tracker.onPause() : tracker.onComplete();
    if (toWrite <= 0) return;
    const next = incrementFocusStats(loadFocusStatsWeb(ROOT), {
      date: "2026-12-03",
      deviceId: "dev-a",
      hour: 9,
      seconds: toWrite,
      completedSession: action === "complete",
    });
    saveFocusStatsWeb(ROOT, next, YEAR, MONTH);
  }

  it("on-complete: pausar no toca la clave mensual; completar escribe una vez", () => {
    const tracker = new FocusCommitTracker(() => "on-complete");
    apply(tracker, "pause", 10);
    expect(loadFocusStatsWeb(ROOT).days).toEqual([]);
    expect(tracker.pendingSeconds).toBe(10);

    tracker.onStart(false); // reanudar
    apply(tracker, "complete", 5);
    const stats = loadFocusStatsWeb(ROOT);
    expect(stats.days).toHaveLength(1);
    expect(stats.days[0].focusSeconds).toBe(15);
    expect(stats.days[0].completedSessions).toBe(1);
    expect(Object.keys(localStorage).some((key) => key.includes("focus-stats-monthly"))).toBe(true);
  });

  it("continuous escribe al pausar y al completar", () => {
    const tracker = new FocusCommitTracker(() => "continuous");
    apply(tracker, "pause", 10);
    expect(loadFocusStatsWeb(ROOT).days[0].focusSeconds).toBe(10);
    expect(loadFocusStatsWeb(ROOT).days[0].completedSessions).toBe(0);
    apply(tracker, "complete", 5);
    expect(loadFocusStatsWeb(ROOT).days[0].focusSeconds).toBe(15);
    expect(loadFocusStatsWeb(ROOT).days[0].completedSessions).toBe(1);
  });

  it("salto/reinicio descartan sin tocar la clave mensual", () => {
    const tracker = new FocusCommitTracker(() => "on-complete");
    tracker.add(10);
    tracker.discard();
    apply(tracker, "complete", 0);
    expect(loadFocusStatsWeb(ROOT).days).toEqual([]);
    expect(Object.keys(localStorage).some((key) => key.includes("focus-stats-monthly"))).toBe(false);
  });

  it("la preferencia se normaliza al leer del espejo localStorage", () => {
    expect(normalizeFocusSaveMode("basura")).toBe("on-complete");
    localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, "continuous");
    expect(readFocusSaveMode()).toBe("continuous");
    localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, "basura");
    expect(readFocusSaveMode()).toBe("on-complete");
  });

  it("parseFocusStats/serializeFocusStats no cambian el contrato", () => {
    const original = incrementFocusStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 9, seconds: 600 }
    );
    const serialized = serializeFocusStats(original);
    const parsed = parseFocusStats(serialized);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.stats).toEqual(original);
      expect(serializeFocusStats(parsed.stats)).toBe(serialized);
    }
  });
});
