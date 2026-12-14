import { describe, expect, it } from "vitest";
import {
  POMODORO_STALE_MS,
  POMODORO_STATE_HEADER,
  emptyPomodoroState,
  formatPomodoroClock,
  mergePomodoroState,
  normalizePomodoroStateForSave,
  parsePomodoroState,
  pomodoroProgress,
  serializePomodoroState,
  type PomodoroState,
} from "./pomodoro-state";

function state(overrides: Partial<PomodoroState> = {}): PomodoroState {
  return {
    updatedAt: "2026-12-03T18:04:12.000Z",
    deviceId: "dev-a",
    ownerDeviceId: "dev-a",
    phase: "focus",
    status: "running",
    startedAt: "2026-12-03T18:00:00.000Z",
    durationSeconds: 1500,
    remainingSeconds: 1250,
    sessionIndex: 4,
    heartbeatAt: "2026-12-03T18:04:12.000Z",
    ...overrides,
  };
}

function nowOf(value: PomodoroState): number {
  return Date.parse(value.heartbeatAt);
}

describe("pomodoro-state", () => {
  it("devuelve idle para un archivo vacío o solo con cabecera", () => {
    expect(parsePomodoroState("")).toEqual({ ok: true, state: emptyPomodoroState() });
    expect(parsePomodoroState(POMODORO_STATE_HEADER)).toEqual({
      ok: true,
      state: emptyPomodoroState(),
    });
  });

  it("serializa y vuelve a parsear running y paused", () => {
    for (const status of ["running", "paused"] as const) {
      const original = state({ status });
      const parsed = parsePomodoroState(serializePomodoroState(original), nowOf(original));
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.state).toEqual(original);
    }
  });

  it("parsea idle con startedAt vacío", () => {
    const idle = state({
      status: "idle",
      startedAt: "",
      remainingSeconds: 1500,
    });
    const parsed = parsePomodoroState(serializePomodoroState(idle), nowOf(idle));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state.status).toBe("idle");
  });

  it("el merge gana el updatedAt más reciente y, en empate, el heartbeat", () => {
    const older = state({ updatedAt: "2026-12-03T18:00:00.000Z" });
    const newer = state({ updatedAt: "2026-12-03T18:10:00.000Z", status: "paused" });
    expect(mergePomodoroState(older, newer)).toBe(newer);
    expect(mergePomodoroState(newer, older)).toBe(newer);

    const sameTime = state({
      updatedAt: newer.updatedAt,
      heartbeatAt: "2026-12-03T18:11:00.000Z",
      remainingSeconds: 1000,
    });
    expect(mergePomodoroState(newer, sameTime)).toBe(sameTime);
  });

  it("un heartbeat de más de 12 h se considera idle", () => {
    const stale = state();
    const parsed = parsePomodoroState(
      serializePomodoroState(stale),
      Date.parse(stale.heartbeatAt) + POMODORO_STALE_MS + 1
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.state.status).toBe("idle");
    expect(parsed.state.startedAt).toBe("");
    expect(parsed.state.remainingSeconds).toBe(stale.durationSeconds);
  });

  it("calcula progreso 0, 50 y 100", () => {
    const idle = state({ status: "idle", startedAt: "", remainingSeconds: 1500 });
    expect(pomodoroProgress(idle, nowOf(idle))).toBe(0);

    const half = state({ status: "paused", remainingSeconds: 750 });
    expect(pomodoroProgress(half, nowOf(half))).toBe(0.5);

    const done = state({ status: "paused", remainingSeconds: 0 });
    expect(pomodoroProgress(done, nowOf(done))).toBe(1);

    const runningHalf = state({ remainingSeconds: 750 });
    expect(pomodoroProgress(runningHalf, nowOf(runningHalf))).toBe(0.5);
  });

  it("descuenta el tiempo transcurrido desde el heartbeat", () => {
    const running = state({ remainingSeconds: 1250 });
    const later = nowOf(running) + 300_000;
    expect(pomodoroProgress(running, later)).toBeCloseTo((1500 - 950) / 1500, 6);
  });

  it("muestra el reloj en HH:MM:SS sin decimales", () => {
    expect(formatPomodoroClock(1500)).toBe("25:00");
    expect(formatPomodoroClock(298.99599999999998)).toBe("04:59");
    expect(formatPomodoroClock(0.2)).toBe("00:01");
    expect(formatPomodoroClock(3661)).toBe("01:01:01");
    // Una fase de una hora conserva las horas aunque reste menos.
    expect(formatPomodoroClock(3599, false, true)).toBe("00:59:59");
    expect(formatPomodoroClock(-5)).toBe("00:00");
    expect(formatPomodoroClock(Number.NaN)).toBe("00:00");
    expect(formatPomodoroClock(298.99599999999998, true)).toBe("04:58");
  });

  it("rechaza cabecera, número de campos y valores inválidos", () => {
    expect(parsePomodoroState("otra cosa").ok).toBe(false);
    expect(parsePomodoroState(`${POMODORO_STATE_HEADER}\na|b`).ok).toBe(false);

    const invalidPhase = serializePomodoroState(state()).replace("|focus|", "|otra|");
    expect(parsePomodoroState(invalidPhase).ok).toBe(false);

    const overRemaining = serializePomodoroState(state({ remainingSeconds: 2000 }));
    expect(parsePomodoroState(overRemaining).ok).toBe(false);
  });

  it("normaliza antes de guardar un paused sin startedAt y contadores fuera de rango", () => {
    const fixed = normalizePomodoroStateForSave(
      state({ status: "paused", startedAt: "", remainingSeconds: 99_999 })
    );
    expect(fixed.startedAt).toBe(fixed.updatedAt);
    expect(fixed.remainingSeconds).toBe(fixed.durationSeconds);
    expect(parsePomodoroState(serializePomodoroState(fixed)).ok).toBe(true);
  });

  it("deja intacto un estado válido al normalizarlo", () => {
    const valid = state();
    expect(normalizePomodoroStateForSave(valid)).toEqual(valid);
  });
});
