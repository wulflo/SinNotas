import { afterEach, describe, expect, it, vi } from "vitest";
import { PomodoroTimer } from "./pomodoro-timer";

describe("PomodoroTimer", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("dispara un tick por segundo y marca el heartbeat cada 5", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const timer = new PomodoroTimer({ onTick });
    timer.start();
    expect(timer.running).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(1);
    expect(timer.heartbeatDue()).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(onTick).toHaveBeenCalledTimes(5);
    expect(timer.heartbeatDue()).toBe(true);
  });

  it("no arranca dos veces y se detiene", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const timer = new PomodoroTimer({ onTick });
    timer.start();
    timer.start();
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(1);
    timer.stop();
    expect(timer.running).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(onTick).toHaveBeenCalledTimes(1);
  });

  it("permite otro intervalo y otro múltiplo de heartbeat", () => {
    vi.useFakeTimers();
    const onTick = vi.fn();
    const timer = new PomodoroTimer({ onTick, intervalMs: 500, heartbeatEvery: 2 });
    timer.start();
    vi.advanceTimersByTime(1000);
    expect(onTick).toHaveBeenCalledTimes(2);
    expect(timer.heartbeatDue()).toBe(true);
  });
});
