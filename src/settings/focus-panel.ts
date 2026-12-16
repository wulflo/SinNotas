/**
 * Panel «Enfoque» de Ajustes (Desktop): subsecciones Pomodoro/Estadísticas y
 * las estadísticas de repaso y enfoque del año visible.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el estado que sigue
 * viviendo en la aplicación (contadores de repaso y días de enfoque).
 */
import { currentLanguage } from "../i18n";
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import type { ReviewStatsDay } from "../editor/review-stats";
import { buildFocusAnalytics } from "../views/focus-analytics";
import { buildReviewAnalyticsFromStats, statsReferenceForYear } from "../views/review-analytics";
import { renderStatsChart } from "../views/stats-chart";

export type FocusSettingsSection = "pomodoro" | "statistics";

export const FOCUS_SETTINGS_SECTION_KEY = "sinnotas-focus-settings-section";

export interface FocusPanelHost {
  /** Menú de Ajustes donde viven las subsecciones. */
  getSettingsMenu(): HTMLElement;
  /** Contadores de repaso en memoria. */
  getReviewCounters(): ReviewStatsDay[];
  /** Carga los días de enfoque del año (bóveda) y los devuelve. */
  loadFocusDays(year: number): Promise<readonly FocusStatsDay[]>;
}

let host: FocusPanelHost | null = null;

function getHost(): FocusPanelHost {
  if (!host) throw new Error("focus-panel: falta configureFocusPanel()");
  return host;
}

let statsYear = new Date().getFullYear();
let statsFocusEntries: readonly FocusStatsDay[] = [];

export function getStatsYear(): number {
  return statsYear;
}

/** Actualiza el total de minutos de enfoque de la cabecera. */
export function setFocusTotalMinutes(totalSeconds: number): void {
  const element = document.getElementById("focus-total-minutes");
  if (element) element.textContent = String(Math.floor(totalSeconds / 60));
}

/** Reemplaza los días de enfoque en memoria (p. ej. al borrar logs). */
export function setFocusStatsEntries(entries: readonly FocusStatsDay[]): void {
  statsFocusEntries = entries;
}

export function configureFocusPanel(next: FocusPanelHost): void {
  host = next;
  const menu = next.getSettingsMenu();
  menu
    .querySelectorAll<HTMLButtonElement>("[data-focus-settings-section]")
    .forEach((tab) => {
      tab.addEventListener("click", () => {
        const section = tab.dataset.focusSettingsSection;
        if (section === "pomodoro" || section === "statistics") {
          switchFocusSettingsSection(section);
        }
      });
    });
  switchFocusSettingsSection(readFocusSettingsSection(), false);

  document.getElementById("stats-year-prev")?.addEventListener("click", () => {
    statsYear = Math.max(2000, statsYear - 1);
    void loadStatsYear(statsYear);
  });
  document.getElementById("stats-year-next")?.addEventListener("click", () => {
    statsYear = Math.min(new Date().getFullYear(), statsYear + 1);
    void loadStatsYear(statsYear);
  });
}

export function readFocusSettingsSection(): FocusSettingsSection {
  const stored = localStorage.getItem(FOCUS_SETTINGS_SECTION_KEY);
  return stored === "statistics" ? "statistics" : "pomodoro";
}

export function switchFocusSettingsSection(
  section: FocusSettingsSection,
  persist = true
): void {
  const menu = getHost().getSettingsMenu();
  menu
    .querySelectorAll<HTMLButtonElement>("[data-focus-settings-section]")
    .forEach((tab) => {
      const selected = tab.dataset.focusSettingsSection === section;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
    });
  menu
    .querySelectorAll<HTMLElement>("[data-focus-settings-content]")
    .forEach((panel) => {
      const selected = panel.dataset.focusSettingsContent === section;
      panel.hidden = !selected;
      panel.classList.toggle("active", selected);
    });
  if (persist) localStorage.setItem(FOCUS_SETTINGS_SECTION_KEY, section);
  if (section === "statistics") {
    void loadStatsYear(statsYear);
  }
}

/** Carga los diarios del año visible sin reemplazar los contadores en memoria. */
export async function loadStatsYear(year: number): Promise<void> {
  try {
    statsFocusEntries = await getHost().loadFocusDays(year);
  } catch (error) {
    console.warn("No se pudieron leer las estadísticas de enfoque:", error);
    statsFocusEntries = [];
  }
  renderFocusStatistics();
}

export function renderFocusStatistics(): void {
  const statsYearLabel = document.getElementById("stats-year-label");
  const statReviewsTotal = document.getElementById("stat-reviews-total");
  const statStreakCurrent = document.getElementById("stat-streak-current");
  const statStreakLongest = document.getElementById("stat-streak-longest");
  const statActiveDays = document.getElementById("stat-active-days");
  const statFocusTotal = document.getElementById("stat-focus-total");
  const statFocusMonth = document.getElementById("stat-focus-month");
  const statFocusWeek = document.getElementById("stat-focus-week");
  const statFocusSessions = document.getElementById("stat-focus-sessions");
  const focusTotalMinutesEl = document.getElementById("focus-total-minutes");
  const chartReviewWeekdays = document.getElementById("chart-review-weekdays");
  const chartReviewMonths = document.getElementById("chart-review-months");
  const chartReviewHours = document.getElementById("chart-review-hours");
  const chartFocusMonths = document.getElementById("chart-focus-months");
  const chartFocusHours = document.getElementById("chart-focus-hours");

  const reviewCounters = getHost()
    .getReviewCounters()
    .filter((day) => day.date.startsWith(`${statsYear}-`));
  const reference = statsReferenceForYear(statsYear);
  const review = buildReviewAnalyticsFromStats(reviewCounters, reference, statsYear);
  const focus = buildFocusAnalytics(statsFocusEntries, statsReferenceForYear(statsYear));
  if (statsYearLabel) statsYearLabel.textContent = String(statsYear);
  if (statReviewsTotal) statReviewsTotal.textContent = String(review.totalReviews);
  if (statStreakCurrent) statStreakCurrent.textContent = String(review.currentStreak);
  if (statStreakLongest) statStreakLongest.textContent = String(review.longestStreak);
  if (statActiveDays) statActiveDays.textContent = String(review.activeDays30);
  if (statFocusTotal) statFocusTotal.textContent = String(Math.floor(focus.totalSeconds / 60));
  if (statFocusMonth) statFocusMonth.textContent = String(focus.minutesThisMonth);
  if (statFocusWeek) statFocusWeek.textContent = String(focus.minutesThisWeek);
  if (statFocusSessions) statFocusSessions.textContent = String(focus.sessions);
  if (focusTotalMinutesEl) {
    focusTotalMinutesEl.textContent = String(Math.floor(focus.totalSeconds / 60));
  }

  const weekdays = ["D", "L", "M", "X", "J", "V", "S"];
  const monthLabels = Array.from({ length: 12 }, (_value, index) =>
    new Intl.DateTimeFormat(currentLanguage(), { month: "short" }).format(new Date(statsYear, index, 1))
  );
  const bucketHours = (values: number[]) =>
    Array.from({ length: 6 }, (_value, index) =>
      values.slice(index * 4, index * 4 + 4).reduce((sum, value) => sum + value, 0)
    );
  const hourLabels = Array.from(
    { length: 6 },
    (_value, index) => `${String(index * 4).padStart(2, "0")}–${String(index * 4 + 3).padStart(2, "0")}`
  );
  renderStatsChart(chartReviewWeekdays, review.weekdayCounts, weekdays, (value) => String(value));
  renderStatsChart(chartReviewMonths, review.monthCounts, monthLabels, (value) => String(value));
  renderStatsChart(chartReviewHours, bucketHours(review.hourCounts), hourLabels, (value) => String(value));
  renderStatsChart(chartFocusMonths, focus.monthMinutes, monthLabels, (value) => `${Math.round(value)}m`);
  renderStatsChart(chartFocusHours, bucketHours(focus.hourMinutes), hourLabels, (value) => `${Math.round(value)}m`);
}
