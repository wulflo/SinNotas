/**
 * Intervalo de 1 s del Pomodoro con contador de latidos para decidir cuándo
 * toca heartbeat. Extraído de `review-app.ts` para probarlo con timers falsos.
 */
export interface PomodoroTimerOptions {
  onTick(): void | Promise<void>;
  intervalMs?: number;
  /** Cada cuántos ticks se considera que toca heartbeat (5 por defecto). */
  heartbeatEvery?: number;
}

export class PomodoroTimer {
  private id: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;

  constructor(private readonly options: PomodoroTimerOptions) {}

  get running(): boolean {
    return this.id !== null;
  }

  start(): void {
    if (this.id !== null) return;
    this.ticks = 0;
    this.id = globalThis.setInterval(() => {
      this.ticks += 1;
      void this.options.onTick();
    }, this.options.intervalMs ?? 1000);
  }

  stop(): void {
    if (this.id !== null) globalThis.clearInterval(this.id);
    this.id = null;
  }

  /** ¿Toca heartbeat en este tick? */
  heartbeatDue(): boolean {
    return this.ticks % Math.max(1, this.options.heartbeatEvery ?? 5) === 0;
  }
}
