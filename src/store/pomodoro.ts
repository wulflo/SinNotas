/**
 * Store compartido del Pomodoro.
 *
 * Lee y escribe `.sinnotas/progress/pomodoro-state.txt` y
 * `.sinnotas/progress/focus-stats.txt` en Tauri, y el mismo texto plano en
 * `localStorage` en la demo web. La lógica de fases, timers y UI vive fuera;
 * este módulo solo mantiene el contrato y el merge.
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
  parsePomodoroState,
  pomodoroProgress,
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

export class PomodoroStore {
  private state: PomodoroState = emptyPomodoroState();
  private stats: FocusStatsFile = emptyStats();
  private loaded = false;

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
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  public getState(): PomodoroState {
    return this.state;
  }

  public getStats(): FocusStatsFile {
    return this.stats;
  }

  public getProgress(now = Date.now()): number {
    return pomodoroProgress(this.state, now);
  }

  public async load(force = false): Promise<void> {
    if (this.loaded && !force) return;
    if (isTauri()) {
      const stateResult = parsePomodoroState(await readPomodoroStateCmd());
      if (!stateResult.ok) throw new Error(stateResult.error.message);
      this.state = stateResult.state;

      const statsResult = parseFocusStats(await readFocusStatsCmd());
      if (!statsResult.ok) throw new Error(statsResult.error.message);
      this.stats = statsResult.stats;
    } else {
      this.state = loadPomodoroStateWeb(this.rootPath);
      this.stats = loadFocusStatsWeb(this.rootPath);
    }
    this.loaded = true;
  }

  /** Guarda el estado con merge de último escritor; devuelve el resultante. */
  public async saveState(state: PomodoroState): Promise<PomodoroState> {
    if (isTauri()) {
      const merged = await writePomodoroStateCmd(serializePomodoroState(state));
      const parsed = parsePomodoroState(merged);
      if (!parsed.ok) throw new Error(parsed.error.message);
      this.state = parsed.state;
    } else {
      this.state = savePomodoroStateWeb(this.rootPath, state);
    }
    this.loaded = true;
    return this.state;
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
    const next = incrementFocusStats(this.stats, {
      date: localDate(at),
      deviceId: this.deviceId,
      hour: at.getHours(),
      seconds,
      completedSession,
    });
    if (isTauri()) {
      const merged = await writeFocusStatsCmd(serializeFocusStats(next));
      const parsed = parseFocusStats(merged);
      if (!parsed.ok) throw new Error(parsed.error.message);
      this.stats = parsed.stats;
    } else {
      this.stats = saveFocusStatsWeb(this.rootPath, next);
    }
    this.loaded = true;
    return this.stats;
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

  /** Vuelve a idle sin borrar las estadísticas de enfoque. */
  public async reset(): Promise<PomodoroState> {
    const reset: PomodoroState = {
      ...this.state,
      status: "idle",
      startedAt: "",
      remainingSeconds: this.state.durationSeconds,
      updatedAt: new Date().toISOString(),
      heartbeatAt: new Date().toISOString(),
    };
    return this.saveState(reset);
  }

  /** Borra el estado compartido (solo demo/tests). */
  public clearWebState(): void {
    if (!isTauri()) clearPomodoroStateWeb(this.rootPath);
    this.state = emptyPomodoroState();
    this.loaded = false;
  }
}
