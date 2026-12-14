/**
 * Store compartido del Pomodoro.
 *
 * `pomodoro-state.txt` sigue plano; las estadísticas de enfoque usan la fuente
 * mensual `.sinnotas/progress/focus/<YYYY>/<MM>.txt`: se leen todos los meses
 * y se escribe SOLO el presente. La demo web usa claves mensuales equivalentes.
 */

import { isTauri } from "@tauri-apps/api/core";
import {
  clearFocusScopeCmd,
  readFocusStatsCmd,
  readPomodoroStateCmd,
  writeFocusStatsCmd,
  writePomodoroStateCmd,
} from "../tauri/commands";
import {
  emptyPomodoroState,
  normalizePomodoroStateForSave,
  parsePomodoroState,
  pomodoroProgress,
  pomodoroRemainingSeconds,
  serializePomodoroState,
  type PomodoroState,
} from "../editor/pomodoro-state";
import {
  incrementFocusStats,
  parseFocusStats,
  serializeFocusStats,
  type FocusStatsFile,
} from "../editor/pomodoro-stats";
import type { LogDeleteScope } from "./log-scope";
import {
  clearFocusScopeWeb,
  clearPomodoroStateWeb,
  loadFocusStatsWeb,
  loadPomodoroStateWeb,
  saveFocusStatsWeb,
  savePomodoroStateWeb,
} from "./pomodoro-web";

const DEVICE_ID_STORAGE_KEY = "sinnotas-review-device-id";

/** F10: preferencia local de UI (no se comparte entre dispositivos). */
export type FocusSaveMode = "on-complete" | "continuous";
export const FOCUS_SAVE_MODE_STORAGE_KEY = "sinnotas-pomodoro-focus-save-mode";

/** Normaliza la preferencia; cualquier valor inválido cae al comportamiento pedido. */
export function normalizeFocusSaveMode(value: string | null | undefined): FocusSaveMode {
  return value === "continuous" ? "continuous" : "on-complete";
}

/** `on-complete` por defecto: el foco se escribe al terminar, no al pausar. */
export function readFocusSaveMode(): FocusSaveMode {
  try {
    return normalizeFocusSaveMode(globalThis.localStorage?.getItem(FOCUS_SAVE_MODE_STORAGE_KEY));
  } catch {
    return "on-complete";
  }
}

/**
 * true = la fase se guarda solo al completarse de forma natural.
 * false = modo heredado `continuous`: el flush ocurre al pausar.
 */
export function shouldCommitFocusOnComplete(
  mode: FocusSaveMode = readFocusSaveMode()
): boolean {
  return mode === "on-complete";
}

/**
 * F10: acumulador de segundos de foco y decisión de escritura en cada transición.
 * La UI solo pide los segundos que debe escribir; `on-complete` los difiere hasta
 * la terminación natural y `continuous` conserva el flush al pausar.
 */
export class FocusCommitTracker {
  private pending = 0;

  /** `readMode` se inyecta para tests; por defecto se lee la preferencia en vivo. */
  constructor(private readonly readMode: () => FocusSaveMode = readFocusSaveMode) {}

  public get pendingSeconds(): number {
    return this.pending;
  }

  /** Un tick del dispositivo propietario suma un segundo de foco. */
  public add(seconds = 1): void {
    if (Number.isFinite(seconds) && seconds > 0) this.pending += seconds;
  }

  /** Inicio de fase nueva reinicia el acumulador; reanudar una pausa lo conserva. */
  public onStart(freshPhase: boolean): void {
    if (freshPhase) this.pending = 0;
  }

  /** Pausa: devuelve los segundos a escribir (0 en `on-complete`). */
  public onPause(): number {
    return shouldCommitFocusOnComplete(this.readMode()) ? 0 : this.drain();
  }

  /** Terminación natural: devuelve los segundos pendientes y los descarta. */
  public onComplete(): number {
    return this.drain();
  }

  /** Salto, preparación de fase o reinicio: descarta sin escribir. */
  public discard(): void {
    this.pending = 0;
  }

  private drain(): number {
    const seconds = this.pending;
    this.pending = 0;
    return seconds;
  }
}

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pomodoro-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Identificador opaco compartido con el diario de repasos. */
export function readPomodoroDeviceId(): string {
  try {
    const stored = globalThis.localStorage?.getItem(DEVICE_ID_STORAGE_KEY);
    if (stored && stored.length <= 128) return stored;
    const generated = randomId();
    globalThis.localStorage?.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return "device-local";
  }
}

function localDate(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(
    value.getDate()
  ).padStart(2, "0")}`;
}

function emptyStats(): FocusStatsFile {
  return { version: 1, days: [] };
}

export type PomodoroListener = (state: PomodoroState) => void;

export class PomodoroStore {
  private state: PomodoroState = emptyPomodoroState();
  private stats: FocusStatsFile = emptyStats();
  private loaded = false;
  private readonly listeners = new Set<PomodoroListener>();

  constructor(
    private rootPath: string | null = null,
    private readonly deviceId: string = readPomodoroDeviceId()
  ) {}

  public setRootPath(rootPath: string | null): void {
    if (this.rootPath === rootPath) return;
    this.rootPath = rootPath;
    this.loaded = false;
    this.state = emptyPomodoroState();
    this.stats = emptyStats();
    this.emit();
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  /** F8.1: estado compartido actual. */
  public getPomodoroState(): PomodoroState {
    return this.state;
  }

  /** Compatibilidad; F8.1 nombra `getPomodoroState`. */
  public getState(): PomodoroState {
    return this.state;
  }

  public getStats(): FocusStatsFile {
    return this.stats;
  }

  public getFocusStats(): FocusStatsFile {
    return this.stats;
  }

  public getProgress(now = Date.now()): number {
    return pomodoroProgress(this.state, now);
  }

  /** F8.1: suscripción local para repintar la barra. */
  public subscribe(listener: PomodoroListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snapshot = this.state;
    for (const listener of this.listeners) listener(snapshot);
  }

  /** F8.1: `loadPomodoro`. */
  public async loadPomodoro(force = false): Promise<void> {
    return this.load(force);
  }

  public async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    if (isTauri()) {
      const stateResult = parsePomodoroState(await readPomodoroStateCmd());
      if (stateResult.ok) {
        this.state = stateResult.state;
      } else {
        // Un archivo corrupto no debe bloquear el Pomodoro en Desktop ni en
        // Mobile: se usa un estado vacío en memoria y no se reescribe al leer.
        console.warn("Estado del Pomodoro ilegible; se ignora:", stateResult.error.message);
        this.state = emptyPomodoroState();
      }

      const statsResult = parseFocusStats(await readFocusStatsCmd());
      if (!statsResult.ok) throw new Error(statsResult.error.message);
      this.stats = statsResult.stats;
    } else {
      this.state = loadPomodoroStateWeb(this.rootPath);
      this.stats = loadFocusStatsWeb(this.rootPath);
    }
    this.loaded = true;
    this.emit();
  }

  /** Guarda el estado con merge de último escritor; devuelve el resultante. */
  public async saveState(state: PomodoroState): Promise<PomodoroState> {
    // Nunca escribir un estado que el parser rechazaría (p. ej. paused sin
    // startedAt): eso dejaba el Pomodoro inservible en la siguiente lectura.
    const safe = normalizePomodoroStateForSave(state);
    if (isTauri()) {
      const merged = await writePomodoroStateCmd(serializePomodoroState(safe));
      const parsed = parsePomodoroState(merged);
      if (parsed.ok) {
        this.state = parsed.state;
      } else {
        console.warn("Estado del Pomodoro ilegible tras guardar; se conserva el local:", parsed.error.message);
        this.state = safe;
      }
    } else {
      this.state = savePomodoroStateWeb(this.rootPath, safe);
    }
    this.loaded = true;
    this.emit();
    return this.state;
  }

  /**
   * Segundos restantes en el instante del escrito, antes de mover el heartbeat.
   * Guardar el `remainingSeconds` viejo al refrescar el heartbeat hacía que el
   * reloj volviera al inicio cada 5 s (y al pausar/reanudar).
   */
  private remainingAt(now: Date): number {
    const remaining = pomodoroRemainingSeconds(this.state, now.getTime());
    // `pomodoro-state.txt` solo admite enteros y el reloj muestra segundos
    // completos: ceil conserva la cuenta visible sin perder ni ganar un tick.
    return Math.ceil(remaining);
  }

  /** F8.1: inicia/reinicia una fase; este dispositivo toma ownership. */
  public async startPomodoro(
    phase: PomodoroState["phase"] = "focus",
    durationSeconds = this.state.durationSeconds || 25 * 60,
    now = new Date()
  ): Promise<PomodoroState> {
    const iso = now.toISOString();
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      deviceId: this.deviceId,
      ownerDeviceId: this.deviceId,
      phase,
      status: "running",
      startedAt: iso,
      durationSeconds: Math.max(1, Math.floor(durationSeconds)),
      remainingSeconds: Math.max(1, Math.floor(durationSeconds)),
      heartbeatAt: iso,
    });
  }

  /** F8.1: pausa; conserva los segundos restantes calculados hasta ahora. */
  public async pausePomodoro(now = new Date()): Promise<PomodoroState> {
    // En idle no hay nada que pausar: convertir idle→paused dejaba startedAt
    // vacío y escribía una línea que el parser rechaza.
    if (this.state.status === "idle") return this.state;
    const iso = now.toISOString();
    const remaining = this.remainingAt(now);
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      deviceId: this.deviceId,
      status: "paused",
      remainingSeconds: remaining,
      heartbeatAt: iso,
    });
  }

  /** F8.1: reanuda; este dispositivo puede tomar control al pulsar iniciar/pausar. */
  public async resumePomodoro(now = new Date()): Promise<PomodoroState> {
    const iso = now.toISOString();
    const remaining = this.remainingAt(now);
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      deviceId: this.deviceId,
      ownerDeviceId: this.deviceId,
      status: "running",
      startedAt: iso,
      remainingSeconds: remaining,
      heartbeatAt: iso,
    });
  }

  /** F8.1: vuelve a idle sin borrar las estadísticas de enfoque. */
  public async resetPomodoro(now = new Date()): Promise<PomodoroState> {
    const iso = now.toISOString();
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      deviceId: this.deviceId,
      status: "idle",
      startedAt: "",
      remainingSeconds: this.state.durationSeconds,
      heartbeatAt: iso,
    });
  }

  /** Compatibilidad; F8.1 nombra `resetPomodoro`. */
  public async reset(): Promise<PomodoroState> {
    return this.resetPomodoro();
  }

  /** F8.4: Mobile puede tomar el control al pulsar iniciar/pausar. */
  public async takePomodoroOwnership(now = new Date()): Promise<PomodoroState> {
    const iso = now.toISOString();
    const remaining = this.remainingAt(now);
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      deviceId: this.deviceId,
      ownerDeviceId: this.deviceId,
      remainingSeconds: remaining,
      heartbeatAt: iso,
    });
  }

  /** F8.4: el `owner` escribe heartbeat; los demás solo leen. */
  public async heartbeat(now = new Date()): Promise<PomodoroState> {
    if (this.state.ownerDeviceId && this.state.ownerDeviceId !== this.deviceId) return this.state;
    const iso = now.toISOString();
    const remaining = this.remainingAt(now);
    return this.saveState({
      ...this.state,
      updatedAt: iso,
      remainingSeconds: remaining,
      heartbeatAt: iso,
    });
  }

  private isOwner(): boolean {
    // Si no hay owner todavía, el dispositivo que llama puede sumar; en sesión
    // compartida solo `ownerDeviceId === deviceId` incrementa stats.
    return !this.state.ownerDeviceId || this.state.ownerDeviceId === this.deviceId;
  }

  /**
   * F8.1: registra segundos de enfoque. Solo el dispositivo propietario suma;
   * el resto solo lee y pinta la barra.
   */
  public async recordFocusSeconds(
    seconds: number,
    at = new Date()
  ): Promise<FocusStatsFile> {
    if (!Number.isFinite(seconds) || seconds <= 0) return this.stats;
    if (!this.isOwner()) return this.stats;
    return this.recordFocus(seconds, at, false);
  }

  /** F8.1: registra una sesión completada; solo el owner suma. */
  public async recordCompletedSession(
    at = new Date()
  ): Promise<FocusStatsFile> {
    if (!this.isOwner()) return this.stats;
    return this.recordFocus(0, at, true);
  }

  /**
   * Registra segundos de enfoque. Solo debe llamarlo el dispositivo
   * propietario de la sesión; el resto solo lee y pinta la barra.
   */
  public async recordFocus(
    seconds: number,
    at = new Date(),
    completedSession = false
  ): Promise<FocusStatsFile> {
    if (!this.isOwner()) return this.stats;
    const next = incrementFocusStats(this.stats, {
      date: localDate(at),
      deviceId: this.deviceId,
      hour: at.getHours(),
      seconds,
      completedSession,
    });
    // SOLO el mes actual recibe escritura; nunca se reescribe un mes pasado.
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    if (isTauri()) {
      const merged = await writeFocusStatsCmd(serializeFocusStats(next), year, month);
      const parsed = parseFocusStats(merged);
      if (!parsed.ok) throw new Error(parsed.error.message);
      this.stats = parsed.stats;
    } else {
      this.stats = saveFocusStatsWeb(this.rootPath, next, year, month);
    }
    this.loaded = true;
    return this.stats;
  }

  /** F8.1: `clearFocusScope(scope, year)`. */
  public async clearFocusScope(scope: LogDeleteScope, year: number): Promise<void> {
    return this.clearScope(scope, year);
  }

  /** Borra las estadísticas del ámbito pedido. */
  public async clearScope(scope: LogDeleteScope, year: number): Promise<void> {
    if (isTauri()) {
      await clearFocusScopeCmd(scope, year);
      const statsResult = parseFocusStats(await readFocusStatsCmd());
      if (!statsResult.ok) throw new Error(statsResult.error.message);
      this.stats = statsResult.stats;
    } else {
      clearFocusScopeWeb(this.rootPath, scope, year);
      this.stats = loadFocusStatsWeb(this.rootPath);
    }
  }

  /** Borra el estado compartido (solo demo/tests). */
  public clearWebState(): void {
    if (!isTauri()) clearPomodoroStateWeb(this.rootPath);
    this.state = emptyPomodoroState();
    this.loaded = false;
    this.emit();
  }
}
