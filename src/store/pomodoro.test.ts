// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emptyPomodoroState,
  parsePomodoroState,
  pomodoroProgress,
  pomodoroRemainingSeconds,
  POMODORO_STALE_MS,
} from "../editor/pomodoro-state";
import { parseFocusStats, serializeFocusStats } from "../editor/pomodoro-stats";
import {
  FocusCommitTracker,
  FOCUS_SAVE_MODE_STORAGE_KEY,
  normalizeFocusSaveMode,
  PomodoroStore,
  readFocusSaveMode,
  shouldCommitFocusOnComplete,
  type FocusSaveMode,
} from "./pomodoro";
import { loadReviewStatsWeb, saveReviewStatsWeb } from "./review-stats-web";
import { webPomodoroStateKey } from "./pomodoro-web";
import type { ReviewStatsFile } from "../editor/review-stats";

const ROOT = "/vault/demo";

describe("PomodoroStore en modo web", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("carga vacío, guarda el estado y lo vuelve a leer", async () => {
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.load();
    expect(store.getState()).toEqual(emptyPomodoroState());

    const running = {
      ...emptyPomodoroState(),
      updatedAt: new Date().toISOString(),
      deviceId: "dev-a",
      ownerDeviceId: "dev-a",
      status: "running" as const,
      startedAt: new Date().toISOString(),
      remainingSeconds: 1200,
      heartbeatAt: new Date().toISOString(),
    };
    expect(await store.saveState(running)).toEqual(running);
    expect(store.getProgress(Date.parse(running.heartbeatAt))).toBeCloseTo(0.2, 6);

    await store.load(true);
    expect(store.getState()).toEqual(running);
  });

  it("registra enfoque y borra el ámbito pedido", async () => {
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.load();
    const at = new Date(2026, 11, 3, 9, 30, 0);
    await store.recordFocus(600, at, true);
    expect(store.getStats().days[0].hours[9]).toBe(600);
    expect(store.getStats().days[0].completedSessions).toBe(1);

    await store.clearScope("all", 2026);
    expect(store.getStats().days).toEqual([]);
  });

  it("reset vuelve a idle sin tocar las estadísticas", async () => {
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.load();
    await store.saveState({
      ...emptyPomodoroState(),
      updatedAt: new Date().toISOString(),
      deviceId: "dev-a",
      ownerDeviceId: "dev-a",
      status: "paused",
      startedAt: new Date().toISOString(),
      remainingSeconds: 500,
      heartbeatAt: new Date().toISOString(),
    });
    const reset = await store.reset();
    expect(reset.status).toBe("idle");
    expect(reset.remainingSeconds).toBe(reset.durationSeconds);
  });

  it("pausar en idle no escribe un estado ilegible", async () => {
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.load();
    const paused = await store.pausePomodoro();
    expect(paused.status).toBe("idle");
    expect(paused.startedAt).toBe("");
    expect(parsePomodoroState(localStorage.getItem(webPomodoroStateKey(ROOT))).ok).toBe(true);
  });

  it("F8.8: Desktop inicia → Mobile lee la misma fase y progreso", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const desktop = new PomodoroStore(ROOT, "dev-a");
    const mobile = new PomodoroStore(ROOT, "dev-b");
    await desktop.loadPomodoro();
    const started = await desktop.startPomodoro("focus", 1500);
    expect(started.ownerDeviceId).toBe("dev-a");

    await mobile.loadPomodoro();
    expect(mobile.getPomodoroState().phase).toBe("focus");
    expect(mobile.getPomodoroState().status).toBe("running");
    expect(mobile.getProgress()).toBeCloseTo(pomodoroProgress(started, Date.now()), 6);

    // F8.4: Mobile puede tomar control al iniciar/pausar.
    await mobile.takePomodoroOwnership();
    await mobile.loadPomodoro(true);
    expect(mobile.getPomodoroState().ownerDeviceId).toBe("dev-b");
  });

  it("F8.8: pausa → Mobile refleja el estado compartido", async () => {
    const desktop = new PomodoroStore(ROOT, "dev-a");
    const mobile = new PomodoroStore(ROOT, "dev-b");
    await desktop.loadPomodoro();
    await desktop.startPomodoro("focus", 1500);
    await desktop.pausePomodoro();

    await mobile.loadPomodoro();
    expect(mobile.getPomodoroState().status).toBe("paused");
    await mobile.resumePomodoro();
    await desktop.loadPomodoro(true);
    expect(desktop.getPomodoroState().status).toBe("running");
    expect(desktop.getPomodoroState().ownerDeviceId).toBe("dev-b");
  });

  it("el heartbeat no reinicia la cuenta atrás", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    await store.startPomodoro("focus", 1500);

    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 5));
    await store.heartbeat();

    expect(pomodoroRemainingSeconds(store.getState())).toBe(1495);
    expect(store.getState().remainingSeconds).toBe(1495);
  });

  it("el heartbeat escribe segundos enteros aunque haya milisegundos", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0, 300));
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    await store.startPomodoro("focus", 1500);

    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 5, 700));
    const heartbeat = await store.heartbeat();

    expect(heartbeat.remainingSeconds).toBe(1495);
    const reread = new PomodoroStore(ROOT, "dev-a");
    await reread.loadPomodoro(true);
    expect(reread.getState().remainingSeconds).toBe(1495);
  });

  it("pausar y reanudar conserva los segundos restantes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    await store.startPomodoro("focus", 1500);

    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 5));
    await store.pausePomodoro();
    expect(store.getState().remainingSeconds).toBe(1495);

    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 12));
    await store.resumePomodoro();
    expect(pomodoroRemainingSeconds(store.getState())).toBe(1495);
  });

  it("las fases completadas siguen registrándose en el log de foco tras heartbeats", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0, 250));
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    await store.startPomodoro("focus", 1500);

    // Desktop y Mobile escriben heartbeat cada 5 ticks de 1 s.
    for (let tick = 1; tick <= 6; tick++) {
      vi.setSystemTime(new Date(2026, 11, 3, 9, 0, tick * 5, 250));
      await store.heartbeat();
    }
    expect(pomodoroRemainingSeconds(store.getState())).toBe(1470);

    // La fase acaba: el owner escribe segundos y sesión completada, y prepara el descanso.
    vi.setSystemTime(new Date(2026, 11, 3, 9, 25, 0, 250));
    await store.recordFocusSeconds(1500);
    await store.recordCompletedSession();
    const iso = new Date().toISOString();
    const nextPhase = await store.saveState({
      ...store.getState(),
      phase: "short-break",
      status: "running",
      startedAt: iso,
      heartbeatAt: iso,
      durationSeconds: 300,
      remainingSeconds: 300,
    });

    const text = serializeFocusStats(store.getStats());
    const parsed = parseFocusStats(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.stats.days[0].completedSessions).toBe(1);
    expect(parsed.stats.days[0].focusSeconds).toBe(1500);
    expect(nextPhase.phase).toBe("short-break");
    expect(pomodoroRemainingSeconds(nextPhase)).toBe(300);
  });

  it("tomar el control no reinicia la cuenta del dispositivo que repasaba", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const owner = new PomodoroStore(ROOT, "dev-a");
    await owner.loadPomodoro();
    await owner.startPomodoro("focus", 1500);
    const mobile = new PomodoroStore(ROOT, "dev-b");
    await mobile.loadPomodoro();

    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 5));
    await mobile.takePomodoroOwnership();
    await mobile.loadPomodoro(true);
    expect(pomodoroRemainingSeconds(mobile.getPomodoroState())).toBe(1495);
  });

  it("F8.8: heartbeat viejo → idle al leer el estado compartido", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0, 0));
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    const now = Date.now();
    await store.saveState({
      ...emptyPomodoroState(),
      updatedAt: new Date(now).toISOString(),
      deviceId: "dev-a",
      ownerDeviceId: "dev-a",
      status: "running",
      startedAt: new Date(now).toISOString(),
      durationSeconds: 1500,
      remainingSeconds: 1200,
      heartbeatAt: new Date(now - POMODORO_STALE_MS - 1000).toISOString(),
    });
    const reader = new PomodoroStore(ROOT, "dev-b");
    await reader.loadPomodoro();
    expect(reader.getPomodoroState().status).toBe("idle");
    expect(reader.getPomodoroState().remainingSeconds).toBe(1500);
  });

  it("F8.8: solo el owner suma stats de enfoque", async () => {
    const owner = new PomodoroStore(ROOT, "dev-a");
    const other = new PomodoroStore(ROOT, "dev-b");
    await owner.loadPomodoro();
    await owner.startPomodoro("focus", 1500);

    await other.loadPomodoro();
    await other.recordFocusSeconds(600);
    expect(other.getStats().days).toEqual([]);

    const at = new Date(2026, 11, 3, 9, 0, 0);
    await owner.recordFocusSeconds(600, at);
    await owner.recordCompletedSession(at);
    expect(owner.getStats().days[0].hours[9]).toBe(600);
    expect(owner.getStats().days[0].completedSessions).toBe(1);
  });

  it("F8.8: clearFocusScope borra solo stats de enfoque, no las de repaso", async () => {
    const review: ReviewStatsFile = {
      version: 1,
      days: [{
        date: "2026-12-03",
        deviceId: "dev-a",
        applied: 1,
        undone: 0,
        hours: Array.from({ length: 24 }, () => ({ applied: 0, undone: 0 })),
      }],
    };
    saveReviewStatsWeb(ROOT, review, 2026, 12);
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.loadPomodoro();
    await store.recordFocusSeconds(600, new Date(2026, 11, 3, 9, 0, 0));
    expect(store.getStats().days).toHaveLength(1);

    await store.clearFocusScope("all", 2026);
    expect(store.getStats().days).toEqual([]);
    expect(loadReviewStatsWeb(ROOT).days).toHaveLength(1);
  });

  it("F8.8: no hay JSON de foco", () => {
    new PomodoroStore(ROOT, "dev-a").clearWebState();
    const keys = Object.keys(localStorage);
    expect(keys.some((key) => key.includes("focus-log"))).toBe(false);
    expect(keys.some((key) => key.endsWith(".json"))).toBe(false);
  });
})

describe("F10: guardar el foco solo al completar la etapa", () => {
  const at = new Date(2026, 11, 3, 9, 30, 0);

  async function scenario(mode: FocusSaveMode) {
    const store = new PomodoroStore(ROOT, "dev-a");
    await store.load();
    await store.startPomodoro("focus", 1500);
    const commit = new FocusCommitTracker(() => mode);
    const write = vi.spyOn(store, "recordFocusSeconds");
    return { store, commit, write };
  }

  it("(a) on-complete: pausar no escribe y conserva los segundos", async () => {
    const { commit, write } = await scenario("on-complete");
    commit.add(10);
    expect(commit.onPause()).toBe(0);
    expect(write).not.toHaveBeenCalled();
    expect(commit.pendingSeconds).toBe(10);
  });

  it("(b) completar escribe segundos y sesión una sola vez", async () => {
    const { store, commit, write } = await scenario("on-complete");
    commit.add(10);
    commit.onPause();
    commit.onStart(false); // reanudar
    commit.add(5);
    const seconds = commit.onComplete();
    expect(seconds).toBe(15);
    await store.recordFocusSeconds(seconds, at);
    await store.recordCompletedSession(at);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(15, at);
    expect(store.getStats().days[0].focusSeconds).toBe(15);
    expect(store.getStats().days[0].completedSessions).toBe(1);
    expect(commit.pendingSeconds).toBe(0);
  });

  it("(c) continuous mantiene el flush al pausar", async () => {
    const { store, commit, write } = await scenario("continuous");
    commit.add(10);
    const seconds = commit.onPause();
    await store.recordFocusSeconds(seconds);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(10);
    expect(commit.pendingSeconds).toBe(0);
    commit.add(5);
    await store.recordFocusSeconds(commit.onComplete());
    expect(write).toHaveBeenCalledTimes(2);
  });

  it("(d) salto/reinicio descartan el acumulador sin escribir", async () => {
    const { commit, write } = await scenario("on-complete");
    commit.add(10);
    commit.discard();
    expect(commit.pendingSeconds).toBe(0);
    expect(commit.onComplete()).toBe(0);
    expect(commit.onPause()).toBe(0);
    expect(write).not.toHaveBeenCalled();
  });

  it("(e) fase nueva reinicia el acumulador; reanudar lo conserva", () => {
    const commit = new FocusCommitTracker(() => "on-complete");
    commit.add(7);
    commit.onStart(false);
    expect(commit.pendingSeconds).toBe(7);
    commit.onStart(true);
    expect(commit.pendingSeconds).toBe(0);
  });

  it("(f) preferencia inválida cae a on-complete", () => {
    expect(normalizeFocusSaveMode(null)).toBe("on-complete");
    expect(normalizeFocusSaveMode(undefined)).toBe("on-complete");
    expect(normalizeFocusSaveMode("basura")).toBe("on-complete");
    expect(normalizeFocusSaveMode("continuous")).toBe("continuous");
    expect(normalizeFocusSaveMode("on-complete")).toBe("on-complete");
    localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, "basura");
    expect(readFocusSaveMode()).toBe("on-complete");
    expect(shouldCommitFocusOnComplete()).toBe(true);
    localStorage.setItem(FOCUS_SAVE_MODE_STORAGE_KEY, "continuous");
    expect(readFocusSaveMode()).toBe("continuous");
    expect(shouldCommitFocusOnComplete()).toBe(false);
  });
})
