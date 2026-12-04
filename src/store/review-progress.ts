/**
 * ReviewProgressStore — stats anónimas mensuales + ring de 10.
 *
 * Fuente única: `.sinnotas/progress/reviews/<YYYY>/<MM>.txt` (se leen todos,
 * se escribe solo el mes presente). El ring `.sinnotas/progress/review-ring.txt`
 * es independiente y es la fuente de undo/redo. Markdown sigue siendo la
 * fuente de verdad de tarjetas/FSRS. En modo web se usan claves mensuales
 * equivalentes en `localStorage`. No se leen formatos viejos.
 */

import { isTauri } from "@tauri-apps/api/core";
import {
  clearReviewScopeCmd,
  clearReviewStatsScopeCmd,
  purgeReviewRingCardsCmd,
  readReviewRingCmd,
  readReviewStatsCmd,
  writeReviewRingCmd,
  writeReviewStatsCmd,
} from "../tauri/commands";
import {
  incrementReviewStats,
  parseReviewStats,
  serializeReviewStats,
  type ReviewStatsDay,
  type ReviewStatsFile,
} from "../editor/review-stats";
import {
  REVIEW_RING_LIMIT,
  appendReviewRing,
  parseReviewRing,
  serializeReviewRing,
  type ReviewRingEvent,
  type ReviewRingFile,
  type ReviewRingState,
} from "../editor/review-ring";
import {
  clearReviewScopeWeb,
  clearReviewStatsWeb,
  loadReviewRingWeb,
  loadReviewStatsWeb,
  purgeReviewRingCardsWeb,
  saveReviewRingWeb,
  saveReviewStatsWeb,
} from "./review-stats-web";
import type { LogDeleteScope } from "./log-scope";
import type { FSRSRating } from "../editor/fsrs";
import type { CardScheduleSnapshot } from "../views/flashcards-manager";

/** Compatibilidad de nombre; el evento persistido es `ReviewRingEvent`. */
export type ReviewProgressEvent = ReviewRingEvent;
export type ReviewProgressState = ReviewRingState;

export interface ReviewRecordInput {
  /** Identidad de la nota; no se guarda texto ni ruta. */
  pageId: string;
  /** Identidad del bloque dentro de la nota. */
  blockId: string;
  /** `fc-basic-…`, `fc-cloze-…`, `fc-image-…`. */
  cardId: string;
  rating: FSRSRating;
  before: CardScheduleSnapshot;
  after: CardScheduleSnapshot;
  /** Huella estable sin propiedades FSRS; nunca texto de tarjeta. */
  cardFingerprint?: string;
  /** Instante ISO; por defecto `now`. */
  at?: string;
}

const DEVICE_ID_STORAGE_KEY = "sinnotas-review-device-id";
const MAX_ID_LENGTH = 256;
const MAX_HISTORY_STACK = REVIEW_RING_LIMIT;

function randomId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `review-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function readReviewDeviceId(): string {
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

function safeString(value: unknown, maxLength = MAX_ID_LENGTH): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > maxLength) return null;
  return value;
}

function safeNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/** Copia fiel de un snapshot FSRS; descarta NaN/Infinity. */
export function copySnapshot(value: unknown): CardScheduleSnapshot {
  if (!value || typeof value !== "object") return {};
  const copy: Record<string, unknown> = {};
  for (const [key, fieldValue] of Object.entries(value as Record<string, unknown>)) {
    if (typeof fieldValue === "number" && Number.isFinite(fieldValue)) {
      copy[key] = fieldValue;
    } else if (typeof fieldValue === "string" && fieldValue.length > 0) {
      copy[key] = fieldValue;
    }
  }
  return copy as CardScheduleSnapshot;
}

function sanitizeSnapshot(value: unknown): CardScheduleSnapshot {
  if (!value || typeof value !== "object") return {};
  const candidate = value as Record<string, unknown>;
  const snapshot: CardScheduleSnapshot = {};
  const stability = safeNumber(candidate.stability);
  const difficulty = safeNumber(candidate.difficulty);
  const stabilityFast = safeNumber(candidate.stabilityFast);
  const reps = safeNumber(candidate.reps);
  const lapses = safeNumber(candidate.lapses);
  const intervalDays = safeNumber(candidate.intervalDays);
  const easeFactor = safeNumber(candidate.easeFactor);
  const state = safeNumber(candidate.state);
  const learningStep = safeNumber(candidate.learningStep);
  const lastReviewDate = safeString(candidate.lastReviewDate, 128);
  const dueDate = safeString(candidate.dueDate, 128);

  if (stability !== undefined && stability > 0) snapshot.stability = stability;
  if (difficulty !== undefined && difficulty >= 1 && difficulty <= 10) snapshot.difficulty = difficulty;
  if (stabilityFast !== undefined) snapshot.stabilityFast = stabilityFast;
  if (reps !== undefined) snapshot.reps = Math.max(0, Math.floor(reps));
  if (lapses !== undefined) snapshot.lapses = Math.max(0, Math.floor(lapses));
  if (intervalDays !== undefined) snapshot.intervalDays = Math.max(0, intervalDays);
  if (easeFactor !== undefined) snapshot.easeFactor = Math.max(1, easeFactor);
  if (state !== undefined && Number.isInteger(state) && state >= 0 && state <= 3) {
    snapshot.state = state as 0 | 1 | 2 | 3;
  }
  if (learningStep !== undefined) snapshot.learningStep = Math.max(0, Math.floor(learningStep));
  if (lastReviewDate) snapshot.lastReviewDate = lastReviewDate;
  if (dueDate) snapshot.dueDate = dueDate;
  return snapshot;
}

function emptyStats(): ReviewStatsFile {
  return { version: 1, days: [] };
}

function emptyRing(): ReviewRingFile {
  return { version: 1, events: [] };
}

function eventSort(left: ReviewRingEvent, right: ReviewRingEvent): number {
  return (
    left.at.localeCompare(right.at) ||
    left.updatedAt.localeCompare(right.updatedAt) ||
    left.id.localeCompare(right.id)
  );
}

/**
 * Repositorio de los archivos planos de repaso. En Tauri usa comandos con lock
 * y merge en Rust; en la demo web reutiliza `review-stats-web.ts`. No interpreta
 * JSON legacy.
 */
export class ReviewStatsRepository {
  constructor(private readonly rootPath: string | null = null) {}

  public async loadStats(): Promise<ReviewStatsFile> {
    if (!isTauri()) return loadReviewStatsWeb(this.rootPath);
    const result = parseReviewStats(await readReviewStatsCmd());
    if (!result.ok) throw new Error(result.error.message);
    return result.stats;
  }

  /**
   * Escribe SOLO el mes presente (hora local). El backend filtra los días por
   * `YYYY-MM` y sobrescribe ese único archivo; el pasado nunca se reescribe.
   */
  public async saveStats(stats: ReviewStatsFile, at: Date = new Date()): Promise<ReviewStatsFile> {
    const year = at.getFullYear();
    const month = at.getMonth() + 1;
    if (!isTauri()) return saveReviewStatsWeb(this.rootPath, stats, year, month);
    const result = parseReviewStats(
      await writeReviewStatsCmd(serializeReviewStats(stats), year, month)
    );
    if (!result.ok) throw new Error(result.error.message);
    return result.stats;
  }

  public async loadRing(): Promise<ReviewRingFile> {
    if (!isTauri()) return loadReviewRingWeb(this.rootPath);
    const result = parseReviewRing(await readReviewRingCmd());
    if (!result.ok) throw new Error(result.error.message);
    return result.ring;
  }

  public async saveRing(ring: ReviewRingFile): Promise<ReviewRingFile> {
    if (!isTauri()) return saveReviewRingWeb(this.rootPath, ring);
    const result = parseReviewRing(await writeReviewRingCmd(serializeReviewRing(ring)));
    if (!result.ok) throw new Error(result.error.message);
    return result.ring;
  }

  public async clearScope(scope: LogDeleteScope, year: number): Promise<void> {
    if (isTauri()) {
      await clearReviewScopeCmd(scope, year);
      return;
    }
    clearReviewScopeWeb(this.rootPath, scope, year);
  }

  /**
   * F6.3: borra solo estadísticas de repaso por ámbito; no toca el ring, FSRS
   * ni Pomodoro. Los meses afectados se eliminan, nunca se reescriben.
   */
  public async clearStats(scope: LogDeleteScope, year: number): Promise<void> {
    if (isTauri()) {
      await clearReviewStatsScopeCmd(scope, year);
      return;
    }
    clearReviewStatsWeb(this.rootPath, scope, year);
  }

  public async purgeCards(cardIds: readonly string[]): Promise<ReviewRingFile> {
    if (!isTauri()) return purgeReviewRingCardsWeb(this.rootPath, cardIds);
    const result = parseReviewRing(await purgeReviewRingCardsCmd(cardIds));
    if (!result.ok) throw new Error(result.error.message);
    return result.ring;
  }
}

export class ReviewProgressStore {
  private stats: ReviewStatsFile = emptyStats();
  private ring: ReviewRingFile = emptyRing();
  private loaded = false;
  private loadPromise: Promise<void> | null = null;
  private undoStack: ReviewRingEvent[] = [];
  private redoStack: ReviewRingEvent[] = [];
  private readonly repo: ReviewStatsRepository;
  private readonly deviceId: string;

  constructor(rootPath: string | null = null, repo?: ReviewStatsRepository, deviceId?: string) {
    this.repo = repo ?? new ReviewStatsRepository(rootPath);
    this.deviceId = deviceId ?? readReviewDeviceId();
  }

  public getDeviceId(): string {
    return this.deviceId;
  }

  public async load(force = false): Promise<void> {
    if (this.loadPromise) {
      await this.loadPromise;
      if (!force) return;
    }
    if (this.loaded && !force) return;

    const task = (async () => {
      const [stats, ring] = await Promise.all([this.repo.loadStats(), this.repo.loadRing()]);
      this.stats = stats;
      this.ring = ring;
      this.rebuildStacks(this.deviceId);
      this.loaded = true;
    })();

    this.loadPromise = task;
    try {
      await task;
    } finally {
      if (this.loadPromise === task) this.loadPromise = null;
    }
  }

  /** Reconstruye pilas de este dispositivo a partir del ring persistido. */
  private rebuildStacks(deviceId: string): void {
    const mine = this.ring.events
      .filter((event) => event.deviceId === deviceId)
      .sort(eventSort);
    const applied = mine.filter((event) => event.state === "applied").slice(-MAX_HISTORY_STACK);
    this.undoStack = applied;
    const latestAppliedAt = applied.length > 0 ? applied[applied.length - 1].at : "";
    this.redoStack = mine
      .filter((event) => event.state === "undone" && event.at > latestAppliedAt)
      .sort((left, right) => left.updatedAt.localeCompare(right.updatedAt))
      .slice(-MAX_HISTORY_STACK);
  }

  private validateInput(input: ReviewRecordInput): void {
    if (!safeString(input.pageId)) throw new Error("pageId inválido.");
    if (!safeString(input.blockId)) throw new Error("blockId inválido.");
    if (!safeString(input.cardId)) throw new Error("cardId inválido.");
    if (input.rating !== 1 && input.rating !== 2 && input.rating !== 3 && input.rating !== 4) {
      throw new Error("rating inválido.");
    }
    if (input.at !== undefined && Number.isNaN(Date.parse(input.at))) throw new Error("at inválido.");
    if (input.cardFingerprint !== undefined && !safeString(input.cardFingerprint, 256)) {
      throw new Error("cardFingerprint inválido.");
    }
  }

  /**
   * F4.1: valida, `applied++` + hora local, añade ring `state=applied` recortado
   * a 100, escribe ambos archivos; si falla no se adelanta memoria.
   */
  public async record(input: ReviewRecordInput): Promise<void> {
    this.validateInput(input);
    await this.load();

    const now = new Date();
    const at = input.at && !Number.isNaN(Date.parse(input.at))
      ? new Date(input.at).toISOString()
      : now.toISOString();
    const date = localDate(input.at ? new Date(input.at) : now);
    const hour = (input.at ? new Date(input.at) : now).getHours();

    const event: ReviewRingEvent = {
      id: randomId(),
      updatedAt: at,
      at,
      date,
      deviceId: this.deviceId,
      pageId: input.pageId,
      blockId: input.blockId,
      cardId: input.cardId,
      rating: input.rating,
      ...(input.cardFingerprint ? { cardFingerprint: input.cardFingerprint } : {}),
      before: copySnapshot(sanitizeSnapshot(input.before)),
      after: copySnapshot(sanitizeSnapshot(input.after)),
      state: "applied",
    };

    const prevStats = this.stats;
    const prevRing = this.ring;
    const prevUndo = [...this.undoStack];
    const prevRedo = [...this.redoStack];

    const nextStats = incrementReviewStats(prevStats, {
      date,
      deviceId: this.deviceId,
      hour,
      kind: "applied",
    });
    const nextRing = appendReviewRing(prevRing, event);

    // Escribe ambos archivos; cada archivo es atómico por comando/merge.
    // Si falla, no se deja memoria adelantada.
    await this.repo.saveStats(nextStats);
    try {
      await this.repo.saveRing(nextRing);
    } catch (error) {
      // Best-effort rollback del archivo ya escrito; no se actualiza memoria.
      try {
        await this.repo.saveStats(prevStats);
      } catch (rollbackError) {
        console.error("No se pudo restaurar review-stats tras fallo de ring:", rollbackError);
      }
      throw error;
    }

    this.stats = await this.repo.loadStats().catch(() => nextStats);
    this.ring = await this.repo.loadRing().catch(() => nextRing);
    this.undoStack = [...prevUndo, event].slice(-MAX_HISTORY_STACK);
    this.redoStack = [];
    // Si la recarga no coincide por merge multi-dispositivo, reconstruye.
    this.rebuildStacks(this.deviceId);
    void prevRedo;
  }

  /** Saca el aplicado más reciente de este dispositivo; no persiste. */
  public takeUndo(deviceId: string): ReviewRingEvent | null {
    const id = deviceId || this.deviceId;
    const stack = this.undoStack.filter((event) => event.deviceId === id && event.state === "applied");
    const candidates = stack.length > 0
      ? stack
      : this.ring.events.filter((event) => event.deviceId === id && event.state === "applied").sort(eventSort);
    if (candidates.length === 0) return null;
    const event = candidates[candidates.length - 1];
    this.undoStack = this.undoStack.filter((item) => item.id !== event.id);
    return event;
  }

  /** Devuelve un evento sacado si no se pudo aplicar la transición. */
  public restoreUndo(event: ReviewRingEvent): void {
    if (!this.undoStack.some((item) => item.id === event.id)) {
      this.undoStack = [...this.undoStack, event].sort(eventSort).slice(-MAX_HISTORY_STACK);
    }
  }

  /**
   * `undone++`, `state=undone`, persiste ring+stats. Con `undone-target=a` el
   * contador se registra en el MES ACTUAL: `event.date` puede ser un mes
   * pasado, que permanece inmutable.
   */
  public async commitUndo(event: ReviewRingEvent): Promise<void> {
    const prevStats = this.stats;
    const prevRing = this.ring;
    const prevUndo = [...this.undoStack];
    const prevRedo = [...this.redoStack];

    const now = new Date();
    const updated: ReviewRingEvent = { ...event, state: "undone", updatedAt: now.toISOString() };
    const nextRing = replaceRingEvent(prevRing, updated);
    const nextStats = incrementReviewStats(prevStats, {
      date: localDate(now),
      deviceId: event.deviceId,
      hour: now.getHours(),
      kind: "undone",
    });

    try {
      await this.repo.saveStats(nextStats);
      await this.repo.saveRing(nextRing);
    } catch (error) {
      try { await this.repo.saveStats(prevStats); } catch (rollbackError) {
        console.error("No se pudo restaurar review-stats tras fallo de ring:", rollbackError);
      }
      this.undoStack = [...prevUndo, event].sort(eventSort).slice(-MAX_HISTORY_STACK);
      this.redoStack = prevRedo;
      throw error;
    }

    this.stats = await this.repo.loadStats().catch(() => nextStats);
    this.ring = await this.repo.loadRing().catch(() => nextRing);
    this.redoStack = [...prevRedo, updated].slice(-MAX_HISTORY_STACK);
    this.rebuildStacks(this.deviceId);
  }

  public takeRedo(deviceId: string): ReviewRingEvent | null {
    const id = deviceId || this.deviceId;
    const stack = this.redoStack.filter((event) => event.deviceId === id && event.state === "undone");
    if (stack.length === 0) return null;
    const event = stack[stack.length - 1];
    this.redoStack = this.redoStack.filter((item) => item.id !== event.id);
    return event;
  }

  /** Devuelve un evento sacado si no se pudo aplicar la transición. */
  public restoreRedo(event: ReviewRingEvent): void {
    if (!this.redoStack.some((item) => item.id === event.id)) {
      this.redoStack = [...this.redoStack, event].sort(eventSort).slice(-MAX_HISTORY_STACK);
    }
  }

  /** `applied++`, `state=applied`, simétrico a `commitUndo` (mes actual). */
  public async commitRedo(event: ReviewRingEvent): Promise<void> {
    const prevStats = this.stats;
    const prevRing = this.ring;
    const prevUndo = [...this.undoStack];
    const prevRedo = [...this.redoStack];

    const now = new Date();
    const updated: ReviewRingEvent = { ...event, state: "applied", updatedAt: now.toISOString() };
    const nextRing = replaceRingEvent(prevRing, updated);
    const nextStats = incrementReviewStats(prevStats, {
      date: localDate(now),
      deviceId: event.deviceId,
      hour: now.getHours(),
      kind: "applied",
    });

    try {
      await this.repo.saveStats(nextStats);
      await this.repo.saveRing(nextRing);
    } catch (error) {
      try { await this.repo.saveStats(prevStats); } catch (rollbackError) {
        console.error("No se pudo restaurar review-stats tras fallo de ring:", rollbackError);
      }
      this.undoStack = prevUndo;
      this.redoStack = [...prevRedo, event].sort(eventSort).slice(-MAX_HISTORY_STACK);
      throw error;
    }

    this.stats = await this.repo.loadStats().catch(() => nextStats);
    this.ring = await this.repo.loadRing().catch(() => nextRing);
    this.undoStack = [...prevUndo, updated].slice(-MAX_HISTORY_STACK);
    this.rebuildStacks(this.deviceId);
  }

  public canUndo(deviceId: string): boolean {
    const id = deviceId || this.deviceId;
    return this.undoStack.some((event) => event.deviceId === id && event.state === "applied");
  }

  public canRedo(deviceId: string): boolean {
    const id = deviceId || this.deviceId;
    return this.redoStack.some((event) => event.deviceId === id && event.state === "undone");
  }

  public getStatsCounters(): ReviewStatsDay[] {
    return this.stats.days.map((day) => ({ ...day, hours: day.hours.map((hour) => ({ ...hour })) }));
  }

  public async readYearStats(year: number): Promise<ReviewStatsDay[]> {
    const stats = await this.repo.loadStats();
    const prefix = String(year);
    return stats.days.filter((day) => day.date.startsWith(prefix)).map((day) => ({ ...day, hours: day.hours.map((hour) => ({ ...hour })) }));
  }

  /** Borra stats + ring por `all`/`previous`/`current`, sin backup. */
  public async clearScope(scope: LogDeleteScope, year: number): Promise<void> {
    await this.repo.clearScope(scope, year);
    await this.load(true);
  }

  /**
   * F6.3: borra solo estadísticas de repaso; no toca ring, FSRS ni Pomodoro.
   */
  public async clearStats(scope: LogDeleteScope, year: number): Promise<void> {
    await this.repo.clearStats(scope, year);
    await this.load(true);
  }

  /** Solo quita del ring las entradas de esos `cardId`; no toca stats. */
  public async purgeCards(cardIds: readonly string[]): Promise<void> {
    const ring = await this.repo.purgeCards(cardIds);
    this.ring = ring;
    this.rebuildStacks(this.deviceId);
  }

  public getRing(): readonly ReviewRingEvent[] {
    return this.ring.events;
  }

  /** Compatibilidad F5; F4 expone `getRing`. */
  public getEntries(): readonly ReviewRingEvent[] {
    return this.ring.events;
  }
}

function replaceRingEvent(ring: ReviewRingFile, event: ReviewRingEvent): ReviewRingFile {
  return appendReviewRing(
    { version: 1, events: ring.events.filter((item) => item.id !== event.id) },
    event
  );
}

/** Persiste una transición del diario y compensa la nota si el diario falla. */
export async function persistReviewSnapshotTransition(
  applySnapshot: () => Promise<boolean>,
  persistHistory: () => Promise<void>,
  rollbackSnapshot: () => Promise<boolean>
): Promise<boolean> {
  if (!(await applySnapshot())) return false;
  try {
    await persistHistory();
    return true;
  } catch (error) {
    try {
      if (!(await rollbackSnapshot())) {
        console.error("No se pudo restaurar la nota tras fallar el diario de repasos.");
      }
    } catch (rollbackError) {
      console.error("No se pudo restaurar la nota tras fallar el diario de repasos:", rollbackError);
    }
    throw error;
  }
}
