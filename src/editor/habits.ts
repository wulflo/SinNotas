/**
 * Hábitos: propiedades YAML de las notas de diario que se siguen en el tiempo.
 *
 * Un hábito es una definición local (qué propiedad, cómo interpretarla y cómo
 * pintarla). Los DATOS viven en el Markdown de las notas del diario: borrar un
 * hábito no borra nada de la bóveda, y el índice solo los agrega por fecha.
 */
import type { PageData } from "../types";

export type HabitKind = "number" | "boolean";

/** Tipos de salida disponibles para un hábito. */
export type HabitChartKind =
  | "line"
  | "area"
  | "bar"
  | "stacked"
  | "month"
  | "pie"
  | "gauge";

export interface HabitDefinition {
  id: string;
  /** Clave YAML de la nota de diario (`ejercicio`, `lectura`…). */
  key: string;
  /** Nombre visible; cae a la clave. */
  name: string;
  kind: HabitKind;
  /** Objetivo diario (medidor y barras). */
  goal: number;
  color: string;
  chart: HabitChartKind;
}

export interface HabitSample {
  /** `YYYY-MM-DD`. */
  date: string;
  /** `null` = la propiedad no estaba en esa nota. */
  value: number | null;
}

export interface HabitStats {
  total: number;
  activeDays: number;
  /** Media sobre todos los días del rango (los ausentes cuentan 0). */
  mean: number;
  currentStreak: number;
  maxStreak: number;
}

export const HABITS_STORAGE_KEY = "sinnotas-habits-v1";
export const HABIT_DEFAULT_COLOR = "#3b82f6";
export const HABIT_CHART_KINDS: readonly HabitChartKind[] = [
  "line",
  "area",
  "bar",
  "stacked",
  "month",
  "pie",
  "gauge",
];

export interface HabitStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function normalizeHabit(raw: unknown): HabitDefinition | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const key = typeof value.key === "string" ? value.key.trim() : "";
  if (!key || /[\r\n]/.test(key)) return null;
  const chart = HABIT_CHART_KINDS.includes(value.chart as HabitChartKind)
    ? (value.chart as HabitChartKind)
    : "line";
  return {
    id: typeof value.id === "string" && value.id.trim() ? value.id.trim().slice(0, 60) : habitId(key),
    key: key.slice(0, 120),
    name: typeof value.name === "string" && value.name.trim() ? value.name.trim().slice(0, 60) : key,
    kind: value.kind === "boolean" ? "boolean" : "number",
    goal: Number.isFinite(Number(value.goal)) ? Math.max(0, Number(value.goal)) : 1,
    color: isHexColor(value.color) ? value.color : HABIT_DEFAULT_COLOR,
    chart,
  };
}

/** Id estable a partir de la clave YAML. */
export function habitId(key: string): string {
  return (
    key
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "habito"
  );
}

/** Lee la lista guardada, ignorando entradas inválidas y claves repetidas. */
export function readHabits(storage: HabitStorage | null = safeStorage()): HabitDefinition[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(HABITS_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const habits: HabitDefinition[] = [];
    for (const raw of parsed) {
      const habit = normalizeHabit(raw);
      if (!habit || seen.has(habit.key.toLowerCase())) continue;
      seen.add(habit.key.toLowerCase());
      habits.push(habit);
    }
    return habits;
  } catch {
    return [];
  }
}

export function writeHabits(
  habits: readonly HabitDefinition[],
  storage: HabitStorage | null = safeStorage()
): void {
  if (!storage) return;
  try {
    storage.setItem(HABITS_STORAGE_KEY, JSON.stringify(habits));
  } catch {
    // Sin almacenamiento la sesión sigue funcionando.
  }
}

/** Crea (y valida) una definición; `null` si la clave no sirve o se repite. */
export function createHabit(
  input: Partial<HabitDefinition>,
  existing: readonly HabitDefinition[] = readHabits()
): HabitDefinition | null {
  const habit = normalizeHabit({ ...input, id: input.id ?? (input.key ? habitId(input.key) : "") });
  if (!habit) return null;
  if (existing.some((candidate) => candidate.key.toLowerCase() === habit.key.toLowerCase())) {
    return null;
  }
  const taken = new Set(existing.map((candidate) => candidate.id));
  let id = habit.id;
  let counter = 2;
  while (taken.has(id)) id = `${habit.id}-${counter++}`;
  return { ...habit, id };
}

function safeStorage(): HabitStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Valor YAML escalar de una clave en el frontmatter (tolera `:` y `::`). */
export function frontmatterValue(
  frontmatter: readonly string[] | undefined,
  key: string
): string | undefined {
  if (!frontmatter) return undefined;
  const pattern = new RegExp(`^${escapeRegExp(key)}\\s*::?\\s*(.*)$`, "i");
  for (const line of frontmatter) {
    const match = line.trim().match(pattern);
    if (match) return unquote(match[1].trim());
  }
  return undefined;
}

function unquote(value: string): string {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Fecha `YYYY-MM-DD` de una nota: diario o propiedad `date`/`fecha`. */
export function pageDateKey(page: Pick<PageData, "isJournal" | "journalDate" | "frontmatter">): string | null {
  if (page.isJournal && page.journalDate && DATE_KEY.test(page.journalDate)) {
    return page.journalDate;
  }
  for (const key of ["date", "fecha"]) {
    const raw = frontmatterValue(page.frontmatter, key);
    if (raw && DATE_KEY.test(raw.slice(0, 10))) return raw.slice(0, 10);
  }
  return null;
}

const TRUE_VALUES = new Set(["true", "yes", "si", "sí", "1", "x", "✓", "hecho", "done"]);
const FALSE_VALUES = new Set(["false", "no", "0", "−", "-", "sin hacer"]);

/**
 * Valor del hábito en una nota: número, 1/0 para booleanos o `null` si la
 * propiedad no está. Texto no numérico = 1 en hábitos de tipo contador.
 */
export function habitValue(
  page: Pick<PageData, "frontmatter">,
  habit: Pick<HabitDefinition, "key" | "kind">
): number | null {
  const raw = frontmatterValue(page.frontmatter, habit.key);
  if (raw === undefined || raw === "") return null;
  const normalized = raw.toLowerCase();
  if (habit.kind === "boolean") {
    if (TRUE_VALUES.has(normalized)) return 1;
    if (FALSE_VALUES.has(normalized)) return 0;
    return 1;
  }
  if (TRUE_VALUES.has(normalized)) return 1;
  if (FALSE_VALUES.has(normalized)) return 0;
  const numeric = normalized.replace(",", ".").replace(/[^\d.-]/g, "");
  if (!numeric) return 1;
  const number = Number(numeric);
  return Number.isFinite(number) ? number : 1;
}

function utcDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00Z`);
}

export function addDays(dateKey: string, days: number): string {
  const date = utcDate(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Días `YYYY-MM-DD` de `start` a `end`, ambos incluidos. */
export function eachDateKey(start: string, end: string): string[] {
  if (!DATE_KEY.test(start) || !DATE_KEY.test(end) || start > end) return [];
  const days: string[] = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    days.push(date);
    if (days.length > 3660) break; // cota defensiva (~10 años)
  }
  return days;
}

/**
 * Serie continua por día de un hábito. El rango va del primer al último dato
 * (o el rango indicado); los días sin la propiedad quedan con `value: null`
 * para que el gráfico pueda dibujar huecos y las rachas cortarse.
 */
export function collectHabitSamples(
  pages: readonly PageData[],
  habit: Pick<HabitDefinition, "key" | "kind">,
  range: { start?: string; end?: string } = {}
): HabitSample[] {
  const byDate = new Map<string, number>();
  const allDates: string[] = [];
  for (const page of pages) {
    const date = pageDateKey(page);
    if (!date) continue;
    allDates.push(date);
    const value = habitValue(page, habit);
    if (value !== null) byDate.set(date, value);
  }
  if (allDates.length === 0) return [];
  allDates.sort();
  const start = range.start ?? allDates[0];
  const end = range.end ?? allDates[allDates.length - 1];
  return eachDateKey(start, end).map((date) => ({
    date,
    value: byDate.has(date) ? byDate.get(date)! : null,
  }));
}

/**
 * Recorta la serie al primer y último día con dato: el gráfico se dibuja sobre
 * lo que existe, no sobre todo el rango elegido (que dejaba los puntos
 * aplastados contra un borde).
 */
export function trimHabitSamples(samples: readonly HabitSample[]): HabitSample[] {
  const first = samples.findIndex((sample) => sample.value !== null);
  if (first < 0) return [];
  let last = samples.length - 1;
  while (last > first && samples[last].value === null) last -= 1;
  return samples.slice(first, last + 1);
}

/**
 * Métricas de una serie: un día ausente no aporta a la media (solo cuentan
 * los días con dato; un 0 explícito sí cuenta y baja la media) y corta la racha.
 */
export function habitStats(samples: readonly HabitSample[]): HabitStats {
  let total = 0;
  let presentDays = 0;
  let activeDays = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  for (const sample of samples) {
    if (sample.value !== null) {
      presentDays += 1;
      total += sample.value;
    }
    if ((sample.value ?? 0) > 0) {
      activeDays += 1;
      currentStreak += 1;
      maxStreak = Math.max(maxStreak, currentStreak);
    } else {
      currentStreak = 0;
    }
  }
  return {
    total,
    activeDays,
    mean: presentDays > 0 ? total / presentDays : 0,
    currentStreak,
    maxStreak,
  };
}
