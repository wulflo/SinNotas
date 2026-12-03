// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { emptyPomodoroState } from "../editor/pomodoro-state";
import { PomodoroStore } from "./pomodoro";

const ROOT = "/vault/demo";

describe("PomodoroStore en modo web", () => {
  beforeEach(() => {
    localStorage.clear();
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
});
