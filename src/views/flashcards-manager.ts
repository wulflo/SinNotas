import { Flashcard, PageData, BlockNode, FlashcardType, ImageOcclusionRegion } from "../types";
import {
  CardState,
  computeDueDate,
  FSRSEngine,
  FSRSItem,
  FSRSParameters,
  FSRSRating,
} from "../editor/fsrs";
import { decideAllSchedules, decideSchedule } from "../editor/scheduler";
import {
  isSystemPropertyLine,
  renderMarkdownToHtml,
  stripCardTag,
  stripSystemProperties,
  stripTaskStatus,
} from "../editor/markdown";
import { occlusionGroupKey, parseImageOcclusions, parseOcclusionMode } from "../editor/image-occlusion";
import { countBraceClozeDeletions } from "../editor/flashcard-markers";
import { isLeechPage, isSuspendedBlock, isSuspendedPage } from "../editor/leech";
import { getAllBlocksFlat } from "../editor/tree-engine";

import { escapeHtml } from "../editor/html";

export type FlashcardReviewOrder = "new-first" | "reviews-first" | "mixed";


/** Resumen de tarjetas de una nota, sin aplicar el filtro de repaso activo. */
export interface FlashcardPageStats {
  total: number;
  due: number;
  new: number;
}

/** Texto plano normalizado para buscar dentro de una tarjeta. */
function normalizeCardSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

/** Campos editables de una tarjeta, separados de sus propiedades y prefijo. */
export interface EditableCardFields {
  question: string;
  /** Texto completo del bullet (la respuesta son los bullets hijos). */
  text: string;
}

/**
 * Programación FSRS de un bloque, sin el texto de la tarjeta.
 *
 * El diario de repasos de `progress/` guarda estos valores para poder
 * deshacer/rehacer un repaso sin almacenar el contenido de las notas.
 */
export interface CardScheduleSnapshot {
  stability?: number;
  difficulty?: number;
  /** Rastro rápido de FSRS-7. Ausente en tarjetas anteriores al cambio. */
  stabilityFast?: number;
  reps?: number;
  lapses?: number;
  lastReviewDate?: string;
  intervalDays?: number;
  easeFactor?: number;
  dueDate?: string;
  state?: CardState;
  learningStep?: number;
}

/**
 * Compara dos números de programación con tolerancia relativa.
 *
 * FSRS recalcula intervalos y estabilidades desde otros valores, así que el
 * mismo repaso puede quedar guardado con una diferencia de un último dígito
 * (p. ej. `0.003819444444444444` frente a `0.0038194444444444443`). Exigir
 * igualdad bit a bit hacía que deshacer mostrase falsamente el aviso de
 * «otro dispositivo».
 */
function scheduleNumbersEqual(left: number | undefined, right: number | undefined): boolean {
  if (left === undefined || right === undefined) return left === right;
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
  if (left === right) return true;
  const scale = Math.max(1, Math.abs(left), Math.abs(right));
  return Math.abs(left - right) <= 1e-9 * scale;
}

/**
 * Parsea fechas ISO/`YYYY-MM-DD` sin `Date.parse`: ese coste aparecía una vez
 * por tarjeta al abrir la bóveda. `Date.UTC` sobre componentes es mucho más
 * barato y cubre los formatos que escribe el propio motor (`2026-11-30`,
 * `2026-11-30T10:00:00.000Z`, con offset). Para formatos exóticos se mantiene
 * el fallback.
 */
const ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?(Z|[+-]\d{2}:?\d{2})?$/;

export function parseIsoMs(value: string): number {
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) return Date.parse(value);
  const [, year, month, day, hour, minute, second, millis, zone] = match;
  let time = Date.UTC(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour ?? 0),
    Number(minute ?? 0),
    Number(second ?? 0),
    Number((millis ?? "0").padEnd(3, "0"))
  );
  if (zone && zone !== "Z") {
    const sign = zone[0] === "-" ? -1 : 1;
    const digits = zone.slice(1).replace(":", "");
    const offsetMinutes = Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2));
    time -= sign * offsetMinutes * 60_000;
  }
  return time;
}

/** Compara fechas ISO aunque difieran en la representación de la zona horaria. */
function scheduleDatesEqual(left: string | undefined, right: string | undefined): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  const leftTime = parseIsoMs(left);
  const rightTime = parseIsoMs(right);
  return Number.isFinite(leftTime) && Number.isFinite(rightTime) && leftTime === rightTime;
}

/**
 * Reconstruye el estado de una instantánea antigua que aún no guardaba
 * `card-state`. Las tarjetas con paso de aprendizaje son Learning, las que ya
 * tienen repasos son Review y el resto New.
 */
function inferSnapshotState(snapshot: CardScheduleSnapshot): CardState | undefined {
  if (snapshot.state !== undefined) return snapshot.state;
  if (!snapshot.lastReviewDate) return undefined;
  // Una tarjeta sin `card-state` con paso de aprendizaje y lapsos es
  // Relearning, no Learning: ya se le olvidó antes y está recuperándose.
  if (snapshot.learningStep !== undefined) return (snapshot.lapses ?? 0) > 0 ? 3 : 1;
  if (snapshot.reps !== undefined) return snapshot.reps > 0 ? 2 : 0;
  return 2;
}

/**
 * Separa un bloque de tarjeta en prefijo de tarea, cuerpo visible y
 * propiedades. Las propiedades (`card-s::`, `image-occlusions::`, etc.) se
 * conservan como líneas literales para no perder datos de FSRS ni de otras
 * vistas al editar una tarjeta.
 */
export function splitCardSource(content: string): {
  prefix: string;
  body: string;
  properties: string[];
  hadCardTag: boolean;
} {
  const textLines: string[] = [];
  const properties: string[] = [];
  let sawBody = false;
  content.replace(/\r\n?/g, "\n").split("\n").forEach((rawLine) => {
    const line = rawLine.trim();
    // Las propiedades conocidas (`card-s::`, `last-reviewed::`…) se reconocen
    // siempre. Cualquier otra línea `clave:: valor` solo se considera propiedad
    // después del cuerpo, para no confundir una tarjeta escrita como
    // `Pregunta::Respuesta` (sin espacios) con una propiedad.
    const looksLikeProperty = /^[\w-]+::/i.test(line);
    if (line && (isSystemPropertyLine(line) || (sawBody && looksLikeProperty))) {
      properties.push(line);
      return;
    }
    textLines.push(rawLine);
    if (line) sawBody = true;
  });

  const text = textLines.join("\n").trimEnd();
  const taskPrefix = text.match(/^(TODO|LATER|DOING|NOW|DONE)\s+/i)?.[0] ?? "";
  const body = taskPrefix ? text.slice(taskPrefix.length) : text;
  return {
    prefix: taskPrefix,
    body,
    properties,
    hadCardTag: /#card\b/i.test(body),
  };
}

function joinCardSource(prefix: string, body: string, properties: string[]): string {
  const visible = `${prefix}${body}`.trimEnd();
  return `${visible}${properties.length > 0 ? `\n${properties.join("\n")}` : ""}`;
}

/**
 * Opciones de reprogramación.
 *
 * `anchor: "last-reviewed"` conserva el comportamiento anterior (el
 * vencimiento se calcula desde el último repaso y puede quedar en el
 * pasado). `anchor: "today"` parte del momento actual y es la opción
 * recomendada en la interfaz.
 */
export interface RescheduleFSRSOptions {
  anchor?: "today" | "last-reviewed";
  /** Reloj inyectable para tests. */
  now?: Date;
}

/** Límites diarios de repaso de un mazo (0 o ausente = sin límite). */
export interface FlashcardDailyLimits {
  newPerDay: number;
  reviewsPerDay: number;
}

export interface DailyLimitUsage {
  newUsed: number;
  reviewsUsed: number;
}

/**
 * Tarjetas ya vistas hoy: las nuevas cuentan como «nuevas introducidas» y el
 * resto como repasos. Se cuenta por tarjeta (no por respuesta) a partir de
 * `last-reviewed` en Markdown, así que no necesita contadores externos ni
 * archivos nuevos.
 */
export function dailyLimitUsage(
  cards: readonly Flashcard[],
  now: Date = new Date()
): DailyLimitUsage {
  const today = now.toDateString();
  let newUsed = 0;
  let reviewsUsed = 0;
  for (const card of cards) {
    const last = card.fsrs.lastReviewDate;
    if (!last) continue;
    const date = new Date(last);
    if (!Number.isFinite(date.getTime()) || date.toDateString() !== today) continue;
    if (card.fsrs.reps <= 1) newUsed += 1;
    else reviewsUsed += 1;
  }
  return { newUsed, reviewsUsed };
}

/** Recorta la cola a los cupos restantes del día conservando el orden. */
export function applyDailyLimits(
  cards: readonly Flashcard[],
  limits: FlashcardDailyLimits | null,
  usage: DailyLimitUsage
): Flashcard[] {
  if (!limits) return [...cards];
  const remainingNew =
    limits.newPerDay > 0
      ? Math.max(0, limits.newPerDay - usage.newUsed)
      : Number.POSITIVE_INFINITY;
  const remainingReviews =
    limits.reviewsPerDay > 0
      ? Math.max(0, limits.reviewsPerDay - usage.reviewsUsed)
      : Number.POSITIVE_INFINITY;
  if (
    remainingNew === Number.POSITIVE_INFINITY &&
    remainingReviews === Number.POSITIVE_INFINITY
  ) {
    return [...cards];
  }
  const result: Flashcard[] = [];
  let newCount = 0;
  let reviewCount = 0;
  for (const card of cards) {
    const isNew = !card.fsrs.lastReviewDate || card.fsrs.reps === 0;
    if (isNew) {
      if (newCount >= remainingNew) continue;
      newCount += 1;
    } else {
      if (reviewCount >= remainingReviews) continue;
      reviewCount += 1;
    }
    result.push(card);
  }
  return result;
}

export class FlashcardsManager {
  /** Todas las tarjetas detectadas en la bóveda, sin aplicar el filtro de notas. */
  private allCards: Flashcard[] = [];
  /** Subconjunto de `allCards` limitado a las notas permitidas por el filtro. */
  private cards: Flashcard[] = [];
  private reviewCards: Flashcard[] = [];
  /** Rango aleatorio estable de la sesión para el orden «mixed». */
  private mixedRanks = new Map<string, number>();
  private currentIndex = 0;
  private isAnswerRevealed = false;
  private sessionRevision = 0;
  private fsrs: FSRSEngine;
  private allowedPages: Set<string> | null = null;
  /** Límites diarios del mazo activo; `null` = sin límite. */
  private dailyLimits: FlashcardDailyLimits | null = null;
  /** Hermanas enterradas en esta sesión (se limpian al reiniciar). */
  private buriedCards = new Set<string>();
  /** Lista negra global de notas (siempre excluidas). */
  private excludedPages: Set<string> | null = null;
  /** Lista blanca global de notas (si el ámbito es «solo lista blanca»). */
  private includedPages: Set<string> | null = null;

  /** Lista negra global: se excluye siempre, con o sin mazo activo. */
  public setExcludedPages(titles: readonly string[] | null): void {
    this.excludedPages = titles && titles.length > 0 ? new Set(titles) : null;
  }

  /** Lista blanca global; `null` desactiva el ámbito restringido. */
  public setIncludedPages(titles: readonly string[] | null): void {
    this.includedPages = titles && titles.length > 0 ? new Set(titles) : null;
  }
  /** Conteo barato por nota, incluso para las notas que no se escanean. */
  private cardCountsByPage = new Map<string, FlashcardPageStats>();
  /**
   * Cuando está activo, la cola incluye también las tarjetas que todavía no
   * vencen. Lo usa el modo Aprendizaje para poder repasar toda la bóveda sin
   * tocar el calendario FSRS.
   */
  private includeAllCards = false;

  constructor(parameters?: Partial<FSRSParameters>) {
    this.fsrs = new FSRSEngine(parameters);
  }

  public setFSRSParameters(parameters: FSRSParameters): void {
    this.fsrs = new FSRSEngine(parameters);
  }

  /** Parámetros de FSRS que el motor usa ahora (usados por el recálculo y los fallbacks). */
  public getFSRSParameters(): FSRSParameters {
    return this.fsrs.getParameters();
  }

  /**
   * Define qué notas (páginas) pueden aportar tarjetas a la sesión de repaso.
   * `null` = todas las notas; un array de títulos (aunque esté vacío) = solo esas
   * páginas, y un array vacío significa "ninguna nota".
   * Cada nota actúa como un "pseudo mazo" que contiene sus flashcards.
   */
  public setPageFilter(pageTitles: string[] | null): void {
    this.allowedPages = pageTitles === null ? null : new Set(pageTitles);
  }

  /** Devuelve el filtro de notas activo, o null cuando se repasan todas las notas. */
  public getPageFilter(): string[] | null {
    return this.allowedPages ? Array.from(this.allowedPages).sort() : null;
  }

  /** Conteos por nota del último escaneo (incluye notas fuera del mazo activo). */
  public setCardCounts(counts: ReadonlyMap<string, FlashcardPageStats>): void {
    this.cardCountsByPage = new Map(counts);
  }

  public getCardCounts(): ReadonlyMap<string, FlashcardPageStats> {
    return this.cardCountsByPage;
  }

  /**
   * Incluye en la cola todas las tarjetas del filtro actual, aunque no estén
   * vencidas. Es la base del modo Aprendizaje y también permite repasar de
   * verdad, en la misma sesión, las tarjetas que se acaban de practicar.
   */
  public setIncludeAllCards(include: boolean, order: FlashcardReviewOrder = "new-first"): void {
    this.includeAllCards = include;
    this.applyPageFilter(order);
  }

  /**
   * Reconstruye la cola con todas las tarjetas del filtro actual, ignorando
   * temporalmente su fecha de vencimiento. No cambia `includeAllCards`: los
   * escaneos posteriores vuelven al comportamiento normal si se desactivó el
   * modo Aprendizaje.
   */
  public restartWithAllCards(order: FlashcardReviewOrder = "new-first"): void {
    this.reviewCards = this.orderReviewCards(this.cards, order);
    this.currentIndex = 0;
    this.isAnswerRevealed = false;
  }

  /** Devuelve los títulos de las notas que contienen al menos una flashcard
   * (ignora el filtro de revisión para que el selector nunca se encoge). */
  public getPagesWithCards(): string[] {
    return Array.from(
      new Set([...this.cardCountsByPage.keys(), ...this.allCards.map((card) => card.pageTitle)])
    ).sort();
  }

  /** Devuelve la cantidad de flashcards detectadas en una nota dada (sin filtrar). */
  public getCardCountForPage(pageTitle: string): number {
    return this.cardCountsByPage.get(pageTitle)?.total
      ?? this.allCards.filter((card) => card.pageTitle === pageTitle).length;
  }

  /**
   * Estadísticas por nota en una sola pasada.
   *
   * El mosaico de mazos necesita total/vencidas/nuevas de varias selecciones.
   * Llamar a `getCardCountForPage` por cada mazo multiplicaría el coste por el
   * número de mazos; este mapa se calcula una vez por render.
   */
  public getCardStatsByPage(now = new Date()): Map<string, FlashcardPageStats> {
    if (this.cardCountsByPage.size > 0) return new Map(this.cardCountsByPage);
    const stats = new Map<string, FlashcardPageStats>();
    for (const card of this.allCards) {
      let entry = stats.get(card.pageTitle);
      if (!entry) {
        entry = { total: 0, due: 0, new: 0 };
        stats.set(card.pageTitle, entry);
      }
      entry.total += 1;
      if (this.isDue(card, now)) entry.due += 1;
      if (!card.fsrs.lastReviewDate) entry.new += 1;
    }
    return stats;
  }

  /** Suma las estadísticas de las notas indicadas usando un mapa ya calculado. */
  public static sumCardStats(
    pageTitles: readonly string[],
    statsByPage: ReadonlyMap<string, FlashcardPageStats>
  ): FlashcardPageStats {
    let total = 0;
    let due = 0;
    let newCards = 0;
    for (const title of pageTitles) {
      const entry = statsByPage.get(title);
      if (!entry) continue;
      total += entry.total;
      due += entry.due;
      newCards += entry.new;
    }
    return { total, due, new: newCards };
  }

  /** Suma todas las entradas del mapa (usado por «Todos los mazos»). */
  public static sumAllCardStats(
    statsByPage: ReadonlyMap<string, FlashcardPageStats>
  ): FlashcardPageStats {
    let total = 0;
    let due = 0;
    let newCards = 0;
    for (const entry of statsByPage.values()) {
      total += entry.total;
      due += entry.due;
      newCards += entry.new;
    }
    return { total, due, new: newCards };
  }

  /**
   * Lee una propiedad solo si es una línea `clave:: valor`. Sin el anclaje,
   * un `hint` de `image-occlusions::` o una pregunta que mencionara `card-s::`
   * se convertían en programación FSRS fantasma.
   */
  private static readProperty(content: string, name: string): string | undefined {
    const match = content
      .replace(/\r\n?/g, "\n")
      .match(new RegExp(`(?:^|\\n)[ \\t]*${name}::[ \\t]*([^\\n]*)`, "i"));
    const value = match?.[1]?.trim();
    return value || undefined;
  }

  private static readPropertyNumber(content: string, name: string): number | undefined {
    const value = this.readProperty(content, name);
    if (value === undefined) return undefined;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  /** Quita solo líneas de propiedades FSRS, nunca texto dentro de otras propiedades. */
  private static stripScheduledProperties(content: string): string {
    const names = [
      "card-s-fast", "card-s", "card-d", "card-reps", "card-lapses",
      "card-last-interval", "last-reviewed", "interval-days", "ease-factor",
      "due-date", "card-state", "card-learn-step",
    ];
    return content
      .replace(/\r\n?/g, "\n")
      .split("\n")
      .filter((line) => !names.some((name) => new RegExp(`^[ \\t]*${name}::`, "i").test(line)))
      .join("\n")
      .trim();
  }

  /** Extract FSRS metadata stored in block properties (e.g. card-s:: 2.5) */
  private parseBlockFSRS(content: string): FSRSItem {
    const stability = FlashcardsManager.readPropertyNumber(content, "card-s") ?? 0;
    const stabilityFast = FlashcardsManager.readPropertyNumber(content, "card-s-fast");
    const difficulty = FlashcardsManager.readPropertyNumber(content, "card-d") ?? 5.0;
    const reps = FlashcardsManager.readPropertyNumber(content, "card-reps") ?? 0;
    const lapses = FlashcardsManager.readPropertyNumber(content, "card-lapses") ?? 0;
    const lastReviewed = FlashcardsManager.readProperty(content, "last-reviewed");
    const stateRaw = FlashcardsManager.readPropertyNumber(content, "card-state");
    const learningStep = FlashcardsManager.readPropertyNumber(content, "card-learn-step");

    // Las tarjetas antiguas no guardaban `card-state`. Si tienen un paso de
    // aprendizaje, hay que reconstruir el estado Learning; antes se infería
    // Review en cuanto reps > 0 y la tarjeta saltaba de fase al recargar.
    const state: CardState = stateRaw !== undefined
      ? (stateRaw as CardState)
      : learningStep !== undefined && (reps > 0 || lastReviewed)
        ? lapses > 0
          ? 3
          : 1
        : reps === 0
          ? 0
          : 2;

    const normalizedStability = stability || 0.4;
    return {
      stability: normalizedStability,
      difficulty: difficulty || 5.0,
      // Las tarjetas FSRS-7 no guardaban el rastro rápido. Se usa el mismo
      // ratio con el que FSRS-7 inicializa una tarjeta nueva (0.8 · S).
      stabilityFast:
        stabilityFast !== undefined && Number.isFinite(stabilityFast) && stabilityFast > 0
          ? stabilityFast
          : normalizedStability * 0.8,
      reps,
      lapses,
      state,
      ...(lastReviewed ? { lastReviewDate: lastReviewed } : {}),
      ...(learningStep !== undefined ? { learningStep } : {}),
    };
  }

  private parseIntervalDays(content: string): number {
    const days = FlashcardsManager.readPropertyNumber(content, "interval-days")
      ?? FlashcardsManager.readPropertyNumber(content, "card-last-interval");
    return days !== undefined && days >= 0 ? days : 0;
  }

  private parseEaseFactor(content: string): number {
    const easeFactor = FlashcardsManager.readPropertyNumber(content, "ease-factor") ?? 2.5;
    return easeFactor >= 1.3 ? easeFactor : 2.5;
  }

  private parseDueDate(content: string): string | undefined {
    return FlashcardsManager.readProperty(content, "due-date");
  }

  private parseCreatedAt(content: string): string | undefined {
    return FlashcardsManager.readProperty(content, "created-at");
  }

  /** Sincroniza las fechas numéricas con las propiedades textuales. */
  private syncNumericDates(card: Flashcard): void {
    card.dueDateMsSource = card.dueDate;
    card.dueMs = card.dueDate ? parseIsoMs(card.dueDate) : undefined;
    if (card.dueMs !== undefined && !Number.isFinite(card.dueMs)) card.dueMs = undefined;
    const lastReviewed = card.fsrs.lastReviewDate;
    card.lastReviewedMs = lastReviewed ? parseIsoMs(lastReviewed) : undefined;
    if (card.lastReviewedMs !== undefined && !Number.isFinite(card.lastReviewedMs)) {
      card.lastReviewedMs = undefined;
    }
  }

  private isDue(card: Flashcard, now: Date): boolean {
    // Una `due-date` explícita es la única verdad: vencida si ya pasó o es justo
    // ahora (`due <= now`, precisión de milisegundos, no «hoy vs ahora»). Una
    // tarjeta programada a +1/+2/+5 min no aparece hasta ese momento y una
    // calificación que pospone (p. ej. 1 min) no la vence antes. Un
    // `interval-days` a 0/ausente NO puede convertirla en siempre vencida.
    // `due-date` (fuente de verdad) tiene prioridad sobre `dueMs` (derivado,
    // puede quedar obsoleto si se muta `due-date` sin re-sincronizar).
    const dueDateMs = this.dueDateTimeMs(card);
    if (Number.isFinite(dueDateMs)) return dueDateMs <= now.getTime();

    // Sin `due-date` finita: tarjeta nueva o legacy sin vencimiento explícito.
    const lastReviewed = card.fsrs.lastReviewDate;
    if (!lastReviewed) return true;

    const reviewedAt = card.lastReviewedMs ?? parseIsoMs(lastReviewed);
    if (!Number.isFinite(reviewedAt)) return true;

    const elapsedDays = (now.getTime() - reviewedAt) / 86_400_000;
    return elapsedDays >= card.lastIntervalDays;
  }

  private dueTimeMs(card: Flashcard): number {
    const dueDateMs = this.dueDateTimeMs(card);
    if (Number.isFinite(dueDateMs)) return dueDateMs;

    const lastReviewed = card.fsrs.lastReviewDate;
    if (!lastReviewed) return Number.NEGATIVE_INFINITY;
    const reviewedAt = card.lastReviewedMs ?? parseIsoMs(lastReviewed);
    if (!Number.isFinite(reviewedAt)) return Number.NEGATIVE_INFINITY;
    if (!Number.isFinite(card.lastIntervalDays)) return Number.POSITIVE_INFINITY;
    return reviewedAt + card.lastIntervalDays * 86_400_000;
  }

  private dueDateTimeMs(card: Flashcard): number {
    const cachedDueMs = card.dueMs;
    if (
      card.dueDate === card.dueDateMsSource &&
      typeof cachedDueMs === "number" &&
      Number.isFinite(cachedDueMs)
    ) {
      return cachedDueMs;
    }
    return card.dueDate ? parseIsoMs(card.dueDate) : Number.NaN;
  }

  private parseImageOcclusions(content: string): ImageOcclusionRegion[] {
    return parseImageOcclusions(content);
  }

  private getCardText(block: BlockNode): string {
    return stripCardTag(stripTaskStatus(stripSystemProperties(block.content))).trim();
  }

  /**
   * Rebuild `due-date` from the last review and the scheduled interval.
   * Returns null when the block doesn't have enough valid FSRS metadata.
   */
  public static recalculateDueDate(content: string): string | null {
    const lastReviewedMatch = content.match(/last-reviewed::\s*(\S+)/i);
    const intervalMatch = content.match(/(?:interval-days|card-last-interval)::\s*([\d.]+)/i);
    if (!lastReviewedMatch || !intervalMatch) return null;

    const reviewedAt = parseIsoMs(lastReviewedMatch[1]);
    const intervalDays = Number(intervalMatch[1]);
    if (!Number.isFinite(reviewedAt) || !Number.isFinite(intervalDays) || intervalDays < 0) {
      return null;
    }

    const dueDate = computeDueDate(reviewedAt, intervalDays);
    const existingDueDate = content.match(/(?:^|\n)due-date::\s*(\S+)/i)?.[1];
    if (existingDueDate && parseIsoMs(existingDueDate) === parseIsoMs(dueDate)) return null;

    const withoutDueDate = content.replace(/\n?due-date::[^\n]*/gi, "").trimEnd();
    return `${withoutDueDate}\ndue-date:: ${dueDate}`;
  }

  /** Reprograma tarjetas en Review desde su estabilidad y retención objetivo. */
  public static rescheduleFSRS(
    content: string,
    parameters: FSRSParameters,
    options: RescheduleFSRSOptions = {}
  ): string | null {
    const stateMatch = content.match(/(?:^|\n)card-state::\s*(\d+)/i);
    if (stateMatch) {
      if (Number(stateMatch[1]) !== 2) return null;
    } else if (/(?:^|\n)card-learn-step::/i.test(content)) {
      // Tarjeta anterior a `card-state` que sigue en Learning/Relearning:
      // reprogramarla como Review saltaría el paso de aprendizaje.
      return null;
    }

    const stabilityMatch = content.match(/(?:^|\n)card-s::\s*([\d.]+)/i);
    const difficultyMatch = content.match(/(?:^|\n)card-d::\s*([\d.]+)/i);
    const stabilityFastMatch = content.match(/(?:^|\n)card-s-fast::\s*([\d.]+)/i);
    const reviewedMatch = content.match(/(?:^|\n)last-reviewed::\s*(\S+)/i);
    if (!stabilityMatch || !reviewedMatch) return null;
    const stability = Number(stabilityMatch[1]);
    const difficulty = difficultyMatch ? Number(difficultyMatch[1]) : 5;
    const parsedStabilityFast = stabilityFastMatch ? Number(stabilityFastMatch[1]) : Number.NaN;
    const stabilityFast =
      Number.isFinite(parsedStabilityFast) && parsedStabilityFast > 0
        ? parsedStabilityFast
        : stability * 0.8;
    const reviewedAt = parseIsoMs(reviewedMatch[1]);
    if (!Number.isFinite(stability) || stability <= 0 || !Number.isFinite(reviewedAt)) return null;

    const intervalDays = new FSRSEngine(parameters).nextInterval({
      stability,
      difficulty,
      stabilityFast,
    });
    const anchor = options.anchor ?? "last-reviewed";
    const now = options.now ?? new Date();
    const dueDate = computeDueDate(
      anchor === "today" ? now.getTime() : reviewedAt,
      intervalDays
    );
    let updated = content.replace(/(^|\n)interval-days::[^\n]*/gi, `$1interval-days:: ${intervalDays}`);
    if (!/(?:^|\n)interval-days::/i.test(updated)) updated += `\ninterval-days:: ${intervalDays}`;
    updated = updated.replace(/(^|\n)card-last-interval::[^\n]*/gi, `$1card-last-interval:: ${intervalDays}`);
    updated = updated.replace(/\n?due-date::[^\n]*/gi, "").trimEnd();
    updated += `\ndue-date:: ${dueDate}`;

    // Rastro rápido: las tarjetas anteriores a FSRS-7 no lo guardaban. Se
    // añade una sola vez, con el mismo ratio con el que FSRS-7 inicializa una
    // tarjeta nueva (0.8 · S).
    if (!/(?:^|\n)card-s-fast::\s*[\d.]+/i.test(updated)) {
      const fastLine = `card-s-fast:: ${stabilityFast}`;
      updated = updated.replace(/(^|\n)card-s-fast::[^\n]*/gi, `$1${fastLine}`);
      if (!/(?:^|\n)card-s-fast::/i.test(updated)) {
        updated = `${updated.trimEnd()}\n${fastLine}`;
      }
    }

    return updated === content ? null : updated;
  }

  /**
   * Convierte una tarjeta aprendida con FSRS-4.5 al formato FSRS-7.
   *
   * FSRS-4.5 no guardaba el rastro rápido (`stabilityFast`). Se aproxima como
   * `0.8 · stability`, el mismo ratio con el que FSRS-7 inicializa una tarjeta
   * nueva. Las tarjetas en repaso recalculan su intervalo con FSRS-7; las que
   * están en aprendizaje conservan su paso y su retraso.
   *
   * Devuelve `null` si la tarjeta ya es FSRS-7 o no tiene datos que convertir.
   */
  public static migrateLegacyFSRS(
    content: string,
    parameters: FSRSParameters
  ): string | null {
    // Ya tiene un rastro rápido válido: la tarjeta está en formato FSRS-7.
    const existingFastMatch = content.match(/(?:^|\n)card-s-fast::\s*([\d.]+)/i);
    if (existingFastMatch) {
      const existingFast = Number(existingFastMatch[1]);
      if (Number.isFinite(existingFast) && existingFast > 0) return null;
    }

    const stabilityMatch = content.match(/(?:^|\n)card-s::\s*([\d.]+)/i);
    const lastReviewedMatch = content.match(/(?:^|\n)last-reviewed::\s*(\S+)/i);
    if (!stabilityMatch || !lastReviewedMatch) return null;

    const stability = Number(stabilityMatch[1]);
    const reviewedAt = parseIsoMs(lastReviewedMatch[1]);
    if (!Number.isFinite(stability) || stability <= 0 || !Number.isFinite(reviewedAt)) {
      return null;
    }

    const readNumber = (pattern: RegExp, fallback: number): number => {
      const match = content.match(pattern);
      const value = match ? Number(match[1]) : Number.NaN;
      return Number.isFinite(value) ? value : fallback;
    };
    const readCount = (pattern: RegExp): number => {
      const value = readNumber(pattern, 0);
      return Math.max(0, Math.floor(value));
    };

    const difficulty = Math.min(
      10,
      Math.max(1, readNumber(/(?:^|\n)card-d::\s*([\d.]+)/i, 5))
    );
    const easeFactor = Math.max(
      1.3,
      readNumber(/(?:^|\n)ease-factor::\s*([\d.]+)/i, 2.5)
    );
    const reps = readCount(/(?:^|\n)card-reps::\s*(\d+)/i);
    const lapses = readCount(/(?:^|\n)card-lapses::\s*(\d+)/i);
    const learningStepMatch = content.match(/(?:^|\n)card-learn-step::\s*(\d+)/i);
    const learningStep = learningStepMatch ? Number(learningStepMatch[1]) : undefined;

    const stateMatch = content.match(/(?:^|\n)card-state::\s*([0-3])/i);
    const state: CardState = stateMatch
      ? (Number(stateMatch[1]) as CardState)
      : learningStep !== undefined
        ? lapses > 0
          ? 3
          : 1
        : reps === 0
          ? 0
          : 2;

    // Una tarjeta nueva no tiene programación que convertir.
    if (state === 0) return null;

    const stabilityFast = stability * 0.8;
    let intervalDays: number;
    if (state === 2) {
      intervalDays = new FSRSEngine(parameters).nextInterval({
        stability,
        difficulty,
        stabilityFast,
      });
    } else {
      // Learning/Relearning: el paso corto manda; no se sustituye por un
      // intervalo de repaso.
      const storedInterval = readNumber(
        /(?:^|\n)(?:interval-days|card-last-interval)::\s*([\d.]+)/i,
        Number.NaN
      );
      const steps = state === 3 ? parameters.relearningSteps : parameters.learningSteps;
      const stepIndex = Math.min(
        Math.max(0, learningStep ?? 0),
        Math.max(0, steps.length - 1)
      );
      intervalDays =
        Number.isFinite(storedInterval) && storedInterval >= 0
          ? storedInterval
          : steps.length > 0
            ? steps[stepIndex]
            : 0;
    }

    return this.updateBlockFSRS(
      content,
      {
        stability,
        difficulty,
        stabilityFast,
        reps,
        lapses,
        state,
        lastReviewDate: lastReviewedMatch[1],
        ...(learningStep !== undefined ? { learningStep } : {}),
      },
      intervalDays,
      easeFactor
    );
  }

  /** Remove scheduling metadata so the block becomes a new card again. */
  public static clearFSRSProgress(content: string): string {
    return content
      .split(/\r?\n/)
      .filter((line) =>
        !/^(?:card-s|card-s-fast|card-d|card-reps|card-lapses|card-last-interval|last-reviewed|interval-days|ease-factor|due-date|card-state|card-learn-step)::/i.test(
          line.trim()
        )
      )
      .join("\n")
      .trimEnd();
  }

  private orderReviewCards(cards: Flashcard[], order: FlashcardReviewOrder): Flashcard[] {
    // Prioridad de recolección: pasos intradía → interday → resto (repasos y
    // nuevas en el orden configurado).
    const today = new Date().toDateString();
    const dueDay = (card: Flashcard): string => {
      const ms = this.dueTimeMs(card);
      return Number.isFinite(ms) ? new Date(ms).toDateString() : today;
    };
    const intraday: Flashcard[] = [];
    const interday: Flashcard[] = [];
    const rest: Flashcard[] = [];
    for (const card of cards) {
      const learning = card.fsrs.state === 1 || card.fsrs.state === 3;
      if (!learning) rest.push(card);
      else if (dueDay(card) === today) intraday.push(card);
      else interday.push(card);
    }
    const byDue = (left: Flashcard, right: Flashcard) =>
      this.dueTimeMs(left) - this.dueTimeMs(right);
    intraday.sort(byDue);
    interday.sort(byDue);

    if (order === "mixed") {
      // Rango aleatorio estable por tarjeta: reentrar en la vista (o reescanear)
      // no rebaraja la cola ni cambia la tarjeta actual.
      const shuffled = [...rest].sort(
        (left, right) => this.mixedRank(left) - this.mixedRank(right)
      );
      return [...intraday, ...interday, ...shuffled];
    }

    const isNew = (card: Flashcard) => !card.fsrs.lastReviewDate || card.fsrs.reps === 0;
    const newCards = rest.filter(isNew);
    const reviewedCards = rest.filter((card) => !isNew(card)).sort(byDue);
    const orderedRest = order === "new-first"
      ? [...newCards, ...reviewedCards]
      : [...reviewedCards, ...newCards];
    return [...intraday, ...interday, ...orderedRest];
  }

  /** Rango estable de la sesión para «mixed» (se asigna una vez por tarjeta). */
  private mixedRank(card: Flashcard): number {
    let rank = this.mixedRanks.get(card.id);
    if (rank === undefined) {
      rank = Math.random();
      this.mixedRanks.set(card.id, rank);
    }
    return rank;
  }

  /**
   * Convierte los bullets hijos en una lista HTML anidada. Es importante
   * devolver HTML real (`ul`/`li`) y no líneas con `•`: el renderizador de
   * Markdown de SinNotas conserva los saltos de línea como texto plano, así
   * que las viñetas literales se veían concatenadas y sin jerarquía.
   */
  private formatChildAnswerList(blocks: BlockNode[]): string {
    const items: string[] = [];
    for (const block of blocks) {
      let content: string;
      let imageHtml = "";
      if (block.type === "image") {
        // El bloque imagen guarda la ruta cruda en la primera línea y puede
        // llevar texto en las siguientes (apps similares). `renderInline` no
        // genera `<img>`, así que se construye aquí y el texto restante se
        // renderiza con el mismo saneador que cualquier otro bullet.
        const lines = this.getCardText(block).split(/\r?\n/);
        const source = (lines[0] || "").trim();
        const text = lines.slice(1).join("\n").trim();
        imageHtml = source
          ? `<img class="flashcard-child-image" data-image-source="${escapeHtml(source)}" alt="${escapeHtml(block.imageAlt || source)}">`
          : "";
        content = `${imageHtml}${text ? ` ${renderMarkdownToHtml(text)}` : ""}`;
      } else {
        const text = this.getCardText(block);
        content = text ? renderMarkdownToHtml(text) : "";
      }
      const children = this.formatChildAnswerList(block.children || []);
      if (!content && !children) continue;
      // `<li>` con imagen o tabla: marcarlo para centrar la viñeta
      // verticalmente como en el editor (`::marker` no centra sobre un bloque).
      const itemClasses: string[] = [];
      if (block.type === "image" && imageHtml) itemClasses.push("flashcard-image-item");
      if (/<table\b/.test(content)) itemClasses.push("flashcard-table-item");
      const itemClass = itemClasses.length ? ` class="${itemClasses.join(" ")}"` : "";
      items.push(`<li${itemClass}>${content}${children}</li>`);
    }
    return items.length > 0
      ? `<ul class="flashcard-answer-list">${items.join("")}</ul>`
      : "";
  }

  /**
   * Extrae únicamente las propiedades de programación FSRS del bloque.
   * Devuelve `undefined` para una tarjeta nueva sin metadatos, de modo que al
   * deshacer un repaso se puedan eliminar todas las propiedades añadidas.
   */
  public static readScheduleSnapshot(content: string): CardScheduleSnapshot {
    const num = (name: string) => this.readPropertyNumber(content, name);
    const text = (name: string) => this.readProperty(content, name);
    // Leer solo líneas `clave:: valor` evita que un hint de oclusión con
    // `card-s:: 99` se convierta en una instantánea falsa.
    const snapshot: CardScheduleSnapshot = {
      stability: num("card-s"),
      difficulty: num("card-d"),
      stabilityFast: num("card-s-fast"),
      reps: num("card-reps"),
      lapses: num("card-lapses"),
      lastReviewDate: text("last-reviewed"),
      intervalDays: num("interval-days") ?? num("card-last-interval"),
      easeFactor: num("ease-factor"),
      dueDate: text("due-date"),
      state: num("card-state") as CardState | undefined,
      learningStep: num("card-learn-step"),
    };

    // Las tarjetas antiguas sin rastro rápido se normalizan al mismo ratio con
    // el que FSRS-7 inicializa una tarjeta nueva (0.8 · S).
    if (snapshot.stability !== undefined && snapshot.stabilityFast === undefined) {
      snapshot.stabilityFast = snapshot.stability * 0.8;
    }

    return Object.fromEntries(
      Object.entries(snapshot).filter(([, value]) => value !== undefined)
    ) as CardScheduleSnapshot;
  }

  /**
   * Reemplaza solo las propiedades FSRS de un bloque. Se usa para restaurar
   * el estado anterior/posterior de un repaso conservando el texto, la tarea,
   * la etiqueta #card, las oclusiones y cualquier otra propiedad.
   */
  public static applyScheduleSnapshot(content: string, snapshot: CardScheduleSnapshot): string {
    const cleaned = this.stripScheduledProperties(content);

    // Una tarjeta nueva no tiene last-reviewed: se queda sin programación.
    if (!snapshot.lastReviewDate) return cleaned;

    // Los diarios antiguos no guardaban `state`; se reconstruye para que
    // deshacer un repaso no pierda la fase Learning/Relearning.
    const state = inferSnapshotState(snapshot) ?? 0;
    const stability = Number.isFinite(snapshot.stability) ? snapshot.stability! : 0.4;
    const difficulty = Number.isFinite(snapshot.difficulty) ? snapshot.difficulty! : 5;
    const stabilityFast = Number.isFinite(snapshot.stabilityFast)
      ? snapshot.stabilityFast!
      : stability * 0.8;
    const lines = [
      `card-s:: ${stability}`,
      `card-d:: ${difficulty}`,
      `card-s-fast:: ${stabilityFast}`,
      `card-reps:: ${snapshot.reps ?? 0}`,
      `card-lapses:: ${snapshot.lapses ?? 0}`,
      `last-reviewed:: ${snapshot.lastReviewDate}`,
      `interval-days:: ${snapshot.intervalDays ?? 0}`,
      `ease-factor:: ${snapshot.easeFactor ?? 2.5}`,
      `due-date:: ${
        snapshot.dueDate ??
        computeDueDate(snapshot.lastReviewDate, snapshot.intervalDays ?? 0)
      }`,
      `card-state:: ${state}`,
    ];
    if (snapshot.learningStep !== undefined) {
      lines.push(`card-learn-step:: ${snapshot.learningStep}`);
    }
    return `${cleaned}\n${lines.join("\n")}`;
  }

  /**
   * Huella estable de una tarjeta, sin propiedades FSRS.
   *
   * Los ids de bloque (`b-N`) se asignan por índice al parsear cada nota, así
   * que cambian al insertar o borrar un bullet. El diario necesita una
   * referencia que sobreviva a esos cambios para no aplicar un repaso a la
   * tarjeta equivocada. Se guarda solo un hash, nunca el texto de la nota.
   */
  public static cardFingerprint(content: string, cardType: FlashcardType, discriminator = ""): string {
    const visible = stripSystemProperties(content)
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    let hash = 2166136261; // FNV-1a de 32 bits
    const input = `${cardType}|${visible}|${discriminator}`;
    for (let index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  /** Compara dos programaciones normalizando números y fechas. */
  public static scheduleSnapshotsEqual(
    left: CardScheduleSnapshot,
    right: CardScheduleSnapshot
  ): boolean {
    // Las instantáneas anteriores a FSRS-7 no guardaban `stabilityFast`.
    // `readScheduleSnapshot` las normaliza a 0.8·S, así que la comparación debe
    // aplicar el mismo criterio o todos los repasos antiguos parecerían haber
    // cambiado en otro dispositivo y no se podrían deshacer.
    const normalizedStabilityFast = (snapshot: CardScheduleSnapshot): number | undefined =>
      snapshot.stabilityFast ??
      (snapshot.stability !== undefined ? snapshot.stability * 0.8 : undefined);

    const floatFields = ["stability", "difficulty", "stabilityFast", "intervalDays", "easeFactor"] as const;
    for (const field of floatFields) {
      const leftValue = field === "stabilityFast" ? normalizedStabilityFast(left) : left[field];
      const rightValue = field === "stabilityFast" ? normalizedStabilityFast(right) : right[field];
      if (!scheduleNumbersEqual(leftValue, rightValue)) return false;
    }

    const integerFields = ["reps", "lapses", "learningStep"] as const;
    for (const field of integerFields) {
      if ((left[field] ?? null) !== (right[field] ?? null)) return false;
    }

    if ((inferSnapshotState(left) ?? null) !== (inferSnapshotState(right) ?? null)) return false;
    if (!scheduleDatesEqual(left.lastReviewDate, right.lastReviewDate)) return false;
    if (!scheduleDatesEqual(left.dueDate, right.dueDate)) return false;

    return true;
  }

  /** Format block content with FSRS properties appended or updated */
  public static updateBlockFSRS(
    content: string,
    fsrs: FSRSItem,
    intervalDays: number,
    easeFactor: number
  ): string {
    // Quita solo líneas de propiedades FSRS, nunca values dentro de un hint
    // de oclusión; además normaliza CRLF para no mezclar saltos al escribir.
    const cleaned = this.stripScheduledProperties(content);

    const lastReviewed = fsrs.lastReviewDate || new Date().toISOString();
    const dueDate = computeDueDate(lastReviewed, intervalDays);
    const stability = Number.isFinite(fsrs.stability) ? fsrs.stability : 0.4;
    const difficulty = Number.isFinite(fsrs.difficulty) ? fsrs.difficulty : 5;
    const stabilityFast = Number.isFinite(fsrs.stabilityFast)
      ? fsrs.stabilityFast!
      : stability * 0.8;
    const props = `\ncard-s:: ${stability}\ncard-d:: ${difficulty}\ncard-s-fast:: ${stabilityFast}\ncard-reps:: ${fsrs.reps}\ncard-lapses:: ${fsrs.lapses}\nlast-reviewed:: ${lastReviewed}\ninterval-days:: ${intervalDays}\nease-factor:: ${easeFactor}\ndue-date:: ${dueDate}\ncard-state:: ${fsrs.state}${fsrs.learningStep !== undefined ? `\ncard-learn-step:: ${fsrs.learningStep}` : ""}`;
    return cleaned + props;
  }

  /**
   * Devuelve los campos editables de la tarjeta sin tocar el contenido original.
   * En tarjetas cloze no existe una separación pregunta/respuesta en el `.md`:
   * ambas se generan desde los marcadores `==...==` o `{{c1::...}}`, por lo que
   * se expone un único texto editable.
   */
  /**
   * Materializa el HTML de una tarjeta solo cuando va a mostrarse. El scan
   * guarda Markdown plano; aquí se paga DOMPurify por la tarjeta visible y no
   * por las 10.000 de la bóveda.
   */
  /**
   * Define `question`/`answer` como getters diferidos: el HTML se genera la
   * primera vez que alguien los lee, no durante el escaneo. Así el código que
   * ya usaba `card.question` sigue funcionando sin cambios.
   */
  private deferRender(card: Flashcard): void {
    const source = card.renderSource;
    if (!source) return;
    let questionHtml: string | undefined;
    let answerHtml: string | undefined;
    Object.defineProperty(card, "question", {
      configurable: true,
      enumerable: true,
      get: () => {
        if (questionHtml === undefined) {
          questionHtml = renderMarkdownToHtml(
            source.question,
            source.cloze
              ? { cloze: "gap" }
              : source.clozeTarget !== undefined
                ? { clozeTarget: source.clozeTarget }
                : undefined
          );
        }
        return questionHtml;
      },
      set: (value: string) => {
        questionHtml = value;
      },
    });
    Object.defineProperty(card, "answer", {
      configurable: true,
      enumerable: true,
      get: () => {
        if (answerHtml === undefined) {
          answerHtml = source.answerIsHtml
            ? source.answer
            : renderMarkdownToHtml(
                source.answer,
                source.cloze || source.clozeTarget !== undefined ? { cloze: "reveal" } : undefined
              );
          if (source.extraHtml) answerHtml += source.extraHtml;
          if (!answerHtml && source.fallback) answerHtml = renderMarkdownToHtml(source.fallback);
        }
        return answerHtml;
      },
      set: (value: string) => {
        answerHtml = value;
      },
    });
  }

  public materializeCard(card: Flashcard): Flashcard {
    if (!card.renderSource) return card;
    // Leerlos dispara los getters diferidos una sola vez.
    void card.question;
    void card.answer;
    delete card.renderSource;
    return card;
  }

  public static readEditableFields(content: string, _cardType: FlashcardType): EditableCardFields {
    const { body } = splitCardSource(content);
    const clean = stripCardTag(body).trim();
    return { question: clean, text: clean };
  }

  /**
   * Reconstruye el contenido de un bloque editando solo la pregunta/respuesta.
   *
   * Mantiene intactos el prefijo de tarea, la etiqueta `#card`, las propiedades
   * del bloque (FSRS, oclusiones, fechas…) y su orden. El llamador solo debe
   * asignar el resultado al bloque activo y guardar la página completa, de modo
   * que `save_page` reciba también el frontmatter y el resto de bloques sin
   * cambios.
   */
  public static applyCardEdit(
    content: string,
    _cardType: FlashcardType,
    fields: Pick<EditableCardFields, "question" | "text">
  ): string {
    const { prefix, body, properties, hadCardTag } = splitCardSource(content);
    const cardTag = hadCardTag ? " #card" : "";
    const cleanText = stripCardTag(body).trim();
    const text = stripCardTag(fields.text || fields.question || cleanText).trim();
    return joinCardSource(prefix, `${text}${cardTag}`, properties);
  }

  /**
   * Reescanea la bóveda conservando la tarjeta activa (por id) y su estado de
   * revelado. Se usa después de editar una tarjeta para refrescar su HTML sin
   * reiniciar la sesión de repaso.
   */
  public refreshCard(
    pages: PageData[],
    cardId: string,
    order: FlashcardReviewOrder = "new-first",
    revealed = false
  ): Flashcard | null {
    this.scanVault(pages, order);
    const index = this.reviewCards.findIndex((card) => card.id === cardId);
    if (index < 0) return null;
    this.currentIndex = index;
    this.isAnswerRevealed = revealed;
    return this.reviewCards[index];
  }

  /**
   * Refresca una sola tarjeta tras cambiar la programación de su bloque
   * (deshacer/rehacer un repaso). Evita reescanear las 1.500 notas completas:
   * solo actualiza los metadatos FSRS de la tarjeta en memoria y reconstruye
   * la cola, conservando la tarjeta activa si sigue existiendo.
   */
  public refreshCardSchedule(
    cardId: string,
    blockContent: string,
    order: FlashcardReviewOrder = "new-first",
    activeCardId: string | null = null,
    revealed = false
  ): Flashcard | null {
    const card = this.allCards.find((candidate) => candidate.id === cardId);
    if (!card) return null;

    card.fsrs = this.parseBlockFSRS(blockContent);
    card.lastIntervalDays = this.parseIntervalDays(blockContent);
    card.easeFactor = this.parseEaseFactor(blockContent);
    card.createdAt = this.parseCreatedAt(blockContent);
    card.dueDate = this.parseDueDate(blockContent);
    this.syncNumericDates(card);

    this.applyPageFilter(order);
    const keepId = activeCardId ?? cardId;
    const index = this.reviewCards.findIndex((candidate) => candidate.id === keepId);
    if (index >= 0) {
      this.currentIndex = index;
      this.isAnswerRevealed = revealed;
    }
    return card;
  }

  /**
   * Scan entire vault for both Basic cards and Cloze deletions.
   * El escaneo siempre recorre todas las notas; el filtro de páginas se aplica
   * después, sobre el resultado, para que `allCards` siga reflejando la bóveda completa.
   */
  /**
   * Actualiza la programación de una tarjeta SIN reconstruir la cola.
   *
   * `refreshCardSchedule` vuelve a filtrar por "vencida ahora" y, con el orden
   * `mixed`, rebaraja la cola: al deshacer, el contador saltaba de "7 de 7" a
   * "2 de 4" o "4 de 6" y parecía otra tarjeta. Durante una sesión de repaso
   * el conjunto y el orden deben permanecer fijos.
   */
  public updateCardInSession(
    cardId: string,
    blockContent: string,
    activeCardId: string | null = null,
    revealed = false
  ): Flashcard | null {
    const card = this.allCards.find((candidate) => candidate.id === cardId);
    if (!card) return null;
    card.fsrs = this.parseBlockFSRS(blockContent);
    card.lastIntervalDays = this.parseIntervalDays(blockContent);
    card.easeFactor = this.parseEaseFactor(blockContent);
    card.createdAt = this.parseCreatedAt(blockContent);
    card.dueDate = this.parseDueDate(blockContent);
    this.syncNumericDates(card);

    const activeId = activeCardId ?? cardId;
    const index = this.reviewCards.findIndex((candidate) => candidate.id === activeId);
    if (index >= 0) {
      this.currentIndex = index;
      this.isAnswerRevealed = revealed;
    }
    return card;
  }

  /**
   * Detecta tarjetas en un subconjunto de notas sin tocar el estado del
   * manager. Es la pieza que usa `FlashcardLoader` para escanear por lotes y
   * para cachear el resultado por versión del vault.
   */
  /** Conteo sin renderizar: para notas fuera del mazo activo solo importa la cifra. */
  private countCardsCheap(page: PageData): FlashcardPageStats {
    let total = 0;
    const walk = (nodes: BlockNode[]): void => {
      for (const block of nodes) {
        const raw = stripSystemProperties(block.content).trim();
        const occlusions = this.parseImageOcclusions(block.content);
        const occlusionGroups = new Set(occlusions.map((region) => occlusionGroupKey(region))).size;
        if (occlusionGroups > 0) {
          total += occlusionGroups;
        } else if (/==[^=\n]{1,500}==/.test(raw)) {
          total += 1;
        } else {
          const braceDeletions = countBraceClozeDeletions(raw);
          total += braceDeletions > 0 ? braceDeletions : /#card\b/i.test(raw) ? 1 : 0;
        }
        walk(block.children || []);
      }
    };
    walk(page.blocks || []);
    return { total, due: 0, new: total };
  }

  public scanPages(pages: PageData[], countOnly?: ReadonlySet<string>): Flashcard[] {
    const detected: Flashcard[] = [];

    pages.forEach((page) => {
      if (countOnly && !countOnly.has(page.title)) {
        this.cardCountsByPage.set(page.title, this.countCardsCheap(page));
        return;
      }
      const startIndex = detected.length;
      // Se recorre el árbol con el padre inmediato a mano para poder mostrar
      // el bullet que da contexto a la tarjeta (T16). `getAllBlocksFlat` no
      // conserva esa relación y por eso no sirve aquí.
      const allBlocks: Array<{ block: BlockNode; parent: BlockNode | null }> = [];
      const walk = (nodes: BlockNode[], parent: BlockNode | null): void => {
        nodes.forEach((node) => {
          allBlocks.push({ block: node, parent });
          if (node.children.length > 0) walk(node.children, node);
        });
      };
      walk(page.blocks, null);

      allBlocks.forEach(({ block, parent }) => {
        const rawContent = stripSystemProperties(block.content).trim();

        const imageOcclusions = this.parseImageOcclusions(block.content);
        const hasCardTag = /#card\b/i.test(rawContent);
        // Solo cloze `==…==`; el formato inline `::` ya no genera tarjeta.
        const hasMdCloze = /==[^=\n]{1,500}==/.test(rawContent);
        // Cloze por llaves: una tarjeta por eliminación (hermanas del bloque).
        // El resaltado manda: con `==…==` se conserva la tarjeta única histórica.
        const braceDeletions = hasMdCloze ? 0 : countBraceClozeDeletions(rawContent);
        const createdAt = this.parseCreatedAt(block.content);
        const parentContent = this.describeParentBlock(parent);

        const occlusionChildren = this.formatChildAnswerList(block.children || []);
        const occlusionMode = parseOcclusionMode(block.content);
        // Una tarjeta por cId: las regiones agrupadas se preguntan juntas como
        // en editor de oclusión, en vez de generar una tarjeta por región.
        const groups = new Map<string, typeof imageOcclusions>();
        imageOcclusions.forEach((region) => {
          const key = occlusionGroupKey(region);
          const group = groups.get(key);
          if (group) group.push(region);
          else groups.set(key, [region]);
        });
        Array.from(groups.entries()).forEach(([key, group], index) => {
          const region = group[0];
          detected.push({
            id: `fc-image-${page.id}-${block.id}-${index + 1}`,
            pageTitle: page.title,
            blockId: block.id,
            cardType: "image-occlusion",
            // Con una sola región se conserva la huella histórica; al agrupar
            // aparece un discriminador por cId para no mezclar progresos.
            fingerprint: FlashcardsManager.cardFingerprint(
              block.content,
              "image-occlusion",
              groups.size > 1 ? key : ""
            ),
            question: "",
            answer: occlusionChildren,
            fsrs: this.parseBlockFSRS(block.content),
            lastIntervalDays: this.parseIntervalDays(block.content),
            easeFactor: this.parseEaseFactor(block.content),
            createdAt,
            dueDate: this.parseDueDate(block.content),
            imageSource: region.source,
            imageOcclusion: region,
            imageOcclusions: group,
            occlusionAllRegions: imageOcclusions,
            occlusionMode,
            parentContent,
          });
        });

        if (!rawContent) return;

        const cardContent = stripCardTag(stripTaskStatus(rawContent)).trim();

        // A. CLOZE CARD(S): `==…==` es UNA tarjeta por bloque; `{{…}}` es una
        // tarjeta por eliminación, hermanas entre sí (comparten bloque y
        // programación en Markdown, como las regiones de una oclusión).
        if (hasMdCloze || braceDeletions > 0) {
          // Render bajo demanda: el scan guarda solo el Markdown; el HTML se
          // produce al mostrar la tarjeta (o la fila visible del explorador).
          let extraHtml = "";
          if (block.children && block.children.length > 0) {
            const childNotes = this.formatChildAnswerList(block.children);
            if (childNotes) {
              // Mismo marcado que los bullets hijos de una básica.
              extraHtml = childNotes;
            }
          }

          const totalDeletions = hasMdCloze ? 1 : braceDeletions;
          for (let deletion = 1; deletion <= totalDeletions; deletion += 1) {
            detected.push({
              id: hasMdCloze
                ? `fc-cloze-${page.id}-${block.id}`
                : `fc-cloze-${page.id}-${block.id}-${deletion}`,
              pageTitle: page.title,
              blockId: block.id,
              cardType: "cloze",
              // La huella identifica el BLOQUE (para relocalizarlo si cambia el
              // b-N); las eliminaciones se distinguen por el id de la tarjeta.
              fingerprint: FlashcardsManager.cardFingerprint(block.content, "cloze"),
              question: "",
              answer: "",
              renderSource: {
                question: cardContent,
                answer: cardContent,
                cloze: hasMdCloze ? true : undefined,
                clozeTarget: hasMdCloze ? undefined : deletion,
                extraHtml: extraHtml || undefined,
              },
              fsrs: this.parseBlockFSRS(block.content),
              lastIntervalDays: this.parseIntervalDays(block.content),
              easeFactor: this.parseEaseFactor(block.content),
              createdAt,
              dueDate: this.parseDueDate(block.content),
              parentContent,
            });
          }
        }
        // B. BASIC CARD (:: or #card)
        else if (hasCardTag) {
          let question = "";
          let answer = "";
          let extraHtml = "";
          let answerIsHtml = false;

          const childAnswers = this.formatChildAnswerList(block.children || []);
          if (childAnswers) {
            // Ya es HTML (lista anidada); no debe volver a renderizarse.
            extraHtml = childAnswers;
            answerIsHtml = true;
          }

          if (hasCardTag) {
            question = cardContent;
            if (!childAnswers) {
              answer = `Consulta los detalles en la página [[${page.title}]].`;
            }
          }

          if (question) {
            detected.push({
              id: `fc-basic-${page.id}-${block.id}`,
              pageTitle: page.title,
              blockId: block.id,
              cardType: "basic",
              fingerprint: FlashcardsManager.cardFingerprint(block.content, "basic"),
              question: "",
              answer: "",
              renderSource: {
                question,
                answer,
                answerIsHtml,
                extraHtml: extraHtml || undefined,
                fallback: "Sin respuesta explícita.",
              },
              fsrs: this.parseBlockFSRS(block.content),
              lastIntervalDays: this.parseIntervalDays(block.content),
              easeFactor: this.parseEaseFactor(block.content),
              createdAt,
              dueDate: this.parseDueDate(block.content),
              parentContent,
            });
          }
        }
      });
      const pageCards = detected.slice(startIndex);
      if (isLeechPage(page)) {
        // La marca de sanguijuela es informativa: sigue en la cola.
        for (const card of pageCards) card.leeched = true;
      }
      if (isSuspendedPage(page)) {
        // Suspendida: fuera de la cola hasta reactivarla.
        for (const card of pageCards) card.suspended = true;
      }
      // Suspensión por bullet (`card-suspended:: true`): solo esa tarjeta.
      const suspendedBlockIds = new Set(
        getAllBlocksFlat(page.blocks)
          .filter((block) => isSuspendedBlock(block.content))
          .map((block) => block.id)
      );
      if (suspendedBlockIds.size > 0) {
        for (const card of pageCards) {
          if (suspendedBlockIds.has(card.blockId)) card.suspended = true;
        }
      }
      this.cardCountsByPage.set(page.title, {
        total: pageCards.length,
        due: pageCards.filter((card) => this.isDue(card, new Date())).length,
        new: pageCards.filter((card) => !card.fsrs.lastReviewDate).length,
      });
    });

    // Índice de búsqueda listo para el explorador: evita crear un nodo DOM por
    // tarjeta en cada pulsación. Se calcula una vez por tarjeta detectada.
    detected.forEach((card) => {
      this.syncNumericDates(card);
      this.deferRender(card);
    });
    detected.forEach((card) => {
      const source = card.renderSource;
      const raw = source
        ? `${source.question} ${source.answerIsHtml ? "" : source.answer}`
        : `${card.question} ${card.answer}`;
      const plain = `${card.pageTitle} ${raw}`.replace(/<[^>]*>/g, " ");
      card.searchText = normalizeCardSearchText(plain);
    });

    return detected;
  }

  /**
   * Sustituye todas las tarjetas detectadas y reconstruye la cola de repaso.
   * Se llama una sola vez al terminar un escaneo completo (o al usar la caché),
   * nunca por cada lote: así el orden "mixed" no se rebaraja a mitad de carga.
   */
  public setDetectedCards(
    detected: Flashcard[],
    order: FlashcardReviewOrder = "new-first",
    preserve?: { cardId: string; revealed: boolean }
  ): void {
    this.allCards = detected;
    this.applyPageFilter(order, preserve);
  }

  /**
   * HTML breve del bullet padre para dar contexto a una tarjeta. Se ignoran
   * imágenes (no aportan texto legible), las propiedades del sistema y la
   * respuesta de una tarjeta padre (`::`). El Markdown se renderiza con el
   * mismo saneador que el resto de la app, para que wikilinks, negritas y
   * código se vean como en la nota. Se corta a 10 palabras para que la nota
   * no se convierta en un párrafo dentro de la tarjeta. Devuelve undefined si
   * no queda nada útil.
   */
  private describeParentBlock(parent: BlockNode | null): string | undefined {
    if (!parent || parent.type === "image") return undefined;
    const raw = stripSystemProperties(parent.content).trim();
    if (!raw) return undefined;
    const prompt = stripCardTag(stripTaskStatus(raw)).split("::", 1)[0].trim();
    if (!prompt) return undefined;
    const words = prompt.split(/\s+/).filter(Boolean);
    const bounded = words.length > 10 ? `${words.slice(0, 10).join(" ")}…` : prompt;
    const html = renderMarkdownToHtml(bounded).trim();
    return html || undefined;
  }

  /**
   * Reconstruye la cola con las tarjetas que vencen ahora mismo, respetando el
   * filtro de notas y el modo Aprendizaje. La usa la vista al terminar una
   * sesión: si alguna tarjeta programada ya venció (por ejemplo, un "Otra vez"
   * con paso corto), se continúa sin reiniciar a mano (T23).
   */
  public refreshDueQueue(order: FlashcardReviewOrder = "new-first"): number {
    this.applyPageFilter(order);
    return this.reviewCards.length;
  }

  /** Tarjetas del filtro de notas que cumplen la fecha de vencimiento ahora. */
  private dueCandidates(now: Date): Flashcard[] {
    const filtered = this.allowedPages
      ? this.allCards.filter((card) => this.allowedPages!.has(card.pageTitle))
      : this.allCards;
    return this.includeAllCards
      ? filtered
      : filtered.filter((card) => this.isDue(card, now));
  }

  /** Número de tarjetas que entrarían en la cola si se reconstruyera ahora. */
  public countDueCards(): number {
    return this.dueCandidates(new Date()).length;
  }

  /**
   * Añade al final de la cola las tarjetas que han vencido y aún no están
   * pendientes. No reordena ni reinicia el índice: es el mecanismo para que
   * un "Otra vez" con paso de 1 min vuelva a aparecer sin reiniciar la sesión.
   * Las tarjetas ya mostradas (índice < currentIndex) pueden volver a entrar;
   * las que siguen pendientes no se duplican aunque estén vencidas.
   *
   * `reviewCards.length` puede crecer por re-entradas; NO usarlo como total
   * visible. Para contador usar `getPendingCount`, `getUniqueCardCount`, etc.
   * No es un `X in Y` global ni historial `Today`; future-scheduled no pending.
   */
  public appendDueCards(
    now: Date = new Date(),
    learnAheadMs = 0,
    options: { avoidConsecutive?: boolean } = {}
  ): number {
    // `includeAllCards`/Aprendizaje NO colar no-vencidas ni re-append due-time.
    if (this.includeAllCards) return 0;
    // `learn-ahead`: default 0 conserva `due <= now`; opcional puede recoger próximas.
    const effectiveNow = new Date(now.getTime() + Math.max(0, learnAheadMs));
    const pending = new Set(this.reviewCards.slice(this.currentIndex).map((card) => card.id));
    const added: Flashcard[] = [];
    const seen = new Set<string>(pending);
    // `appendDueCards` solo reañade vencidas. `includeAllCards`/Aprendizaje NO
    // debe colar no-vencidas por `dueCandidates`. `applyPageFilter` aparte.
    for (const card of this.cards) {
      if (!this.isDue(card, effectiveNow)) continue;
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      added.push(card);
    }
    if (added.length === 0) return 0;
    // `Otra vez` re-entra al final. Si la tarjeta anterior es la misma y hay
    // otra opción, rotar solo lo añadido; no reordenar pendientes ni índice.
    if (options.avoidConsecutive !== false && added.length > 1) {
      const previousId = this.reviewCards.length > this.currentIndex
        ? this.reviewCards[this.reviewCards.length - 1].id
        : this.reviewCards[this.currentIndex - 1]?.id;
      if (previousId && added[0].id === previousId) {
        added.push(added.shift()!);
      }
    }
    this.reviewCards.push(...added);
    return added.length;
  }

  /** Próximo vencimiento futuro que aún no está pendiente en la cola. */
  public getNextDueMs(now: number = Date.now(), learnAheadMs = 0): number | null {
    const pending = new Set(this.reviewCards.slice(this.currentIndex).map((card) => card.id));
    let nextDueMs = Number.POSITIVE_INFINITY;
    const horizon = now + Math.max(0, learnAheadMs);
    for (const card of this.cards) {
      if (pending.has(card.id)) continue;
      const dueMs = this.dueTimeMs(card);
      if (dueMs > horizon && dueMs < nextDueMs) nextDueMs = dueMs;
    }
    return Number.isFinite(nextDueMs) ? nextDueMs : null;
  }

  public scanVault(
    pages: PageData[],
    order: FlashcardReviewOrder = "new-first",
    preserve?: { cardId: string; revealed: boolean }
  ): Flashcard[] {
    this.setDetectedCards(this.scanPages(pages), order, preserve);
    return this.reviewCards;
  }

  /** Aplica el filtro de notas sobre `allCards` y reconstruye la cola de repaso. */
  private applyPageFilter(
    order: FlashcardReviewOrder,
    preserve?: { cardId: string; revealed: boolean }
  ): void {
    this.cards = (
      this.allowedPages
        ? this.allCards.filter((card) => this.allowedPages!.has(card.pageTitle))
        : this.allCards
    )
      .filter((card) => !this.excludedPages?.has(card.pageTitle))
      .filter((card) => !this.includedPages || this.includedPages.has(card.pageTitle));
    const now = new Date();
    // Las sanguijuelas siguen en la cola (marcadas en la tarjeta): el usuario
    // ve el indicador al repasar y decide si reactivarlas o corregir la nota.
    const sessionCards = (this.includeAllCards
      ? this.cards
      : this.cards.filter((card) => this.isDue(card, now))
    ).filter((card) => !card.suspended && !this.buriedCards.has(card.id));
    // Orden de recolección (intradía → interday → repaso/nuevas) y DESPUÉS
    // los límites diarios, como el sistema de referencia.
    const ordered = this.orderReviewCards(sessionCards, order);
    this.reviewCards = applyDailyLimits(
      ordered,
      this.dailyLimits,
      dailyLimitUsage(this.cards, now)
    );
    this.currentIndex = 0;
    this.isAnswerRevealed = false;
    // Reentrar en la vista no debe saltar a otra tarjeta: si la actual sigue
    // en la cola, se conserva su posición y si estaba revelada.
    if (preserve) {
      const index = this.reviewCards.findIndex((card) => card.id === preserve.cardId);
      if (index >= 0) {
        this.currentIndex = index;
        this.isAnswerRevealed = preserve.revealed;
      }
    }
    this.sessionRevision += 1;
  }

  /** Límites diarios del mazo activo (`null` = sin límite). */
  public setDailyLimits(limits: FlashcardDailyLimits | null): void {
    this.dailyLimits = limits;
  }

  public getDailyLimits(): FlashcardDailyLimits | null {
    return this.dailyLimits;
  }

  public getCardsCount(): number {
    return this.reviewCards.length;
  }

  /** Tarjetas que quedan por mostrar en esta ronda (no historial `Today`). */
  public getPendingCount(): number {
    return Math.max(0, this.reviewCards.length - this.currentIndex);
  }

  /** `id` únicos en cola; `reviewCards.length` puede inflarse por `appendDueCards`. */
  public getUniqueCardCount(): number {
    return new Set(this.reviewCards.map((card) => card.id)).size;
  }

  /** `id` únicos pendientes que ya vencen ahora; no `Today`, no raw `reviewCards`. */
  public getUniqueDueCount(now: Date = new Date()): number {
    return new Set(this.pendingCards().filter((card) => this.isDue(card, now)).map((card) => card.id)).size;
  }

  /** Entradas ya mostradas antes del `currentIndex`; no confundir con `Today`. */
  public getReviewedEntryCount(): number {
    return Math.max(0, Math.min(this.currentIndex, this.reviewCards.length));
  }

  /** `id` únicos ya revisados antes del `currentIndex`; no confundir con `Today`. */
  public getReviewedUniqueCount(): number {
    return new Set(this.reviewCards.slice(0, this.currentIndex).map((card) => card.id)).size;
  }

  /** Repeticiones en cola = entradas raw - `id` únicos. */
  public getRepetitionCount(): number {
    return this.reviewCards.length - this.getUniqueCardCount();
  }

  /** Pending counts por estado FSRS; no `Today`, no raw `reviewCards`. */
  public getNewCount(): number {
    return this.pendingCards().filter((card) => card.fsrs.state === 0).length;
  }

  public getLearningCount(): number {
    return this.pendingCards().filter((card) => card.fsrs.state === 1 || card.fsrs.state === 3).length;
  }

  public getReviewCount(): number {
    return this.pendingCards().filter((card) => card.fsrs.state === 2).length;
  }

  private pendingCards(): Flashcard[] {
    return this.reviewCards.slice(this.currentIndex);
  }

  /**
   * Reconstruye cola limpia sin tocar FSRS en disco. Sync atómico:
   * `clearDue...` y no `appendDueCards` durante rescan deben ir fuera.
   */
  public resetReviewQueue(
    order: FlashcardReviewOrder = "new-first",
    preserve?: { cardId: string; revealed: boolean }
  ): number {
    this.applyPageFilter(order, preserve);
    return this.reviewCards.length;
  }

  /** Alias explícito de reset sin tocar FSRS en disco. */
  public clearReviewQueue(order: FlashcardReviewOrder = "new-first"): number {
    return this.resetReviewQueue(order);
  }

  public getSessionRevision(): number {
    return this.sessionRevision;
  }

  /** Total de tarjetas detectadas en la bóveda, sin aplicar el filtro de notas. */
  public getAllCardsCount(): number {
    return this.allCards.length;
  }

  /** Tarjetas incluidas en el filtro de revisión activo. */
  public getCards(): readonly Flashcard[] {
    return this.cards;
  }

  /** Todas las tarjetas de la bóveda, ignorando el filtro de revisión. */
  public getAllCards(): readonly Flashcard[] {
    return this.allCards;
  }

  public getCurrentIndex(): number {
    return this.currentIndex;
  }

  public getCurrentCard(): Flashcard | null {
    if (this.currentIndex >= this.reviewCards.length) return null;
    return this.reviewCards[this.currentIndex];
  }

  /**
   * Devuelve el id de la tarjeta que sigue a `cardId` en la cola de repaso
   * actual (`reviewCards`), o null si no está en la cola o es la última.
   *
   * Se usa al rehacer un repaso: hay que calcular el "next" ANTES de refrescar,
   * porque `refreshCardSchedule` reconstruye la cola y muda los índices.
   */
  public getNextCardId(cardId: string): string | null {
    const index = this.reviewCards.findIndex((card) => card.id === cardId);
    if (index < 0 || index >= this.reviewCards.length - 1) return null;
    return this.reviewCards[index + 1].id;
  }

  public reveal(): void {
    this.isAnswerRevealed = true;
  }

  public isRevealed(): boolean {
    return this.isAnswerRevealed;
  }

  /**
   * Preview future FSRS outcomes for all 4 ratings (Again, Hard, Good, Easy)
   */
  public getRatingPreviews(): Record<FSRSRating, { intervalDays: number; intervalText: string }> | null {
    const card = this.getCurrentCard();
    if (!card) return null;

    // Misma interpretación que `rate()`: una sola ruta de decisión.
    const decisions = decideAllSchedules(this.fsrs, card.fsrs, {
      elapsedDays: this.elapsedDays(card),
    });
    return {
      1: { intervalDays: decisions[1].intervalDays, intervalText: decisions[1].intervalText },
      2: { intervalDays: decisions[2].intervalDays, intervalText: decisions[2].intervalText },
      3: { intervalDays: decisions[3].intervalDays, intervalText: decisions[3].intervalText },
      4: { intervalDays: decisions[4].intervalDays, intervalText: decisions[4].intervalText },
    };
  }

  /**
   * Apply FSRS rating (1: Again, 2: Hard, 3: Good, 4: Easy).
   *
   * `persist = false` avanza la sesión pero no modifica la programación de la
   * tarjeta. Es lo que usa el modo Aprendizaje: así, al desactivarlo, las
   * tarjetas conservan su estado FSRS y vuelven a estar disponibles para un
   * repaso real.
   */
  public rate(
    rating: FSRSRating,
    persist = true
  ): {
    card: Flashcard;
    fsrs: FSRSItem;
    intervalDays: number;
    easeFactor: number;
  } | null {
    const card = this.getCurrentCard();
    if (!card) return null;

    const chosen = decideSchedule(this.fsrs, card.fsrs, rating, {
      elapsedDays: this.elapsedDays(card),
    });
    // Las regiones hermanas de la misma oclusión no vuelven a salir en esta sesión.
    this.burySiblings(card);

    if (persist) {
      card.fsrs = chosen.item;
      card.lastIntervalDays = chosen.intervalDays;
      // FSRS-7 no usa `ease-factor`; se conserva el valor por compatibilidad
      // con tarjetas antiguas, pero ya no se aplican deltas de SM-2.
      card.dueDate = computeDueDate(
        chosen.item.lastReviewDate || new Date().toISOString(),
        chosen.intervalDays
      );
      this.syncNumericDates(card);
      // Un bloque con varias tarjetas (regiones de oclusión o eliminaciones
      // cloze) tiene UNA sola línea de programación en Markdown. Sincronizar
      // las hermanas en memoria evita que la siguiente calcule desde un estado
      // obsoleto y sobrescriba la programación recién escrita.
      for (const sibling of this.allCards) {
        if (sibling === card) continue;
        if (sibling.pageTitle !== card.pageTitle || sibling.blockId !== card.blockId) continue;
        sibling.fsrs = chosen.item;
        sibling.lastIntervalDays = chosen.intervalDays;
        sibling.dueDate = card.dueDate;
        this.syncNumericDates(sibling);
      }
    }

    this.currentIndex += 1;
    this.isAnswerRevealed = false;

    return {
      card,
      fsrs: chosen.item,
      intervalDays: chosen.intervalDays,
      easeFactor: card.easeFactor,
    };
  }

  /**
   * Entierra las hermanas reales tras responder una tarjeta: las demás
   * tarjetas del mismo bloque (regiones de oclusión o eliminaciones `{{…}}`),
   * que comparten una única línea de programación en Markdown. Básicas y
   * `==…==` producen una sola tarjeta por bloque, así que nunca tienen
   * hermanas; dos bullets de la misma nota sí son independientes y no se
   * entierran (una página-tema no se limita a una tarjeta por sesión).
   * El entierro dura la sesión y se limpia al reiniciar.
   */
  private burySiblings(card: Flashcard): void {
    const siblings = new Set(
      this.allCards
        .filter(
          (candidate) =>
            candidate.id !== card.id &&
            candidate.pageTitle === card.pageTitle &&
            candidate.blockId === card.blockId
        )
        .map((candidate) => candidate.id)
    );
    if (siblings.size === 0) return;
    // Nunca enterrar la última pendiente: la sesión no debe terminar solo
    // porque la siguiente tarjeta comparte nota con la recién calificada.
    const pendingAfter = this.reviewCards
      .slice(this.currentIndex + 1)
      .filter(
        (candidate) =>
          !siblings.has(candidate.id) && !this.buriedCards.has(candidate.id)
      );
    if (pendingAfter.length === 0) return;
    siblings.forEach((id) => this.buriedCards.add(id));
    // Al quitar pendientes anteriores a la posición actual hay que ajustar el
    // índice para no saltarse la siguiente tarjeta.
    const removedBefore = this.reviewCards
      .slice(0, this.currentIndex)
      .filter((candidate) => siblings.has(candidate.id)).length;
    this.reviewCards = this.reviewCards.filter(
      (candidate) => candidate.id === card.id || !siblings.has(candidate.id)
    );
    this.currentIndex = Math.max(0, this.currentIndex - removedBefore);
  }

  private elapsedDays(card: Flashcard): number {
    if (!card.fsrs.lastReviewDate) return 0;
    const reviewedAt = parseIsoMs(card.fsrs.lastReviewDate);
    if (!Number.isFinite(reviewedAt)) return 0;
    return Math.max(0, (Date.now() - reviewedAt) / 86_400_000);
  }

  public restart(): void {
    this.currentIndex = 0;
    this.isAnswerRevealed = false;
    this.buriedCards.clear();
  }
}
