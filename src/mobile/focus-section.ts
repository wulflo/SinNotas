/**
 * Sección «Enfoque y repasos» de los ajustes Mobile: métricas y gráficas del
 * año elegido a partir de las estadísticas mensuales. Extraída de
 * `review-app.ts` con un `Host` explícito.
 */
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import type { ReviewStatsDay } from "../editor/review-stats";
import { translate } from "../i18n";
import { buildFocusAnalytics } from "../views/focus-analytics";
import { buildReviewAnalyticsFromStats, statsReferenceForYear } from "../views/review-analytics";
import { renderStatsChart } from "../views/stats-chart";
import { MOBILE_ICONS } from "./mobile-icons";

export interface FocusSectionHost {
  /** Carga (tolerante a errores) las stats de repaso y el estado del Pomodoro. */
  load(): Promise<void>;
  /** ¿La sección de Enfoque sigue abierta en este panel? */
  isCurrent(panel: HTMLElement): boolean;
  getYear(): number;
  setYear(year: number): void;
  getReviewCounters(): ReviewStatsDay[];
  getFocusDays(): FocusStatsDay[];
  /** Vuelve a pintar la sección (cambio de año). */
  rerender(panel: HTMLElement): void;
}

export async function renderFocusSection(
  panel: HTMLElement,
  host: FocusSectionHost
): Promise<void> {
  await host.load();
  // Las cargas son asíncronas: si mientras tanto se abrió otra sección, no
  // pintar «Enfoque y repasos» encima de su contenido.
  if (!host.isCurrent(panel)) return;

  const year = host.getYear();
  const reference = statsReferenceForYear(year);
  // F5.8/F8.6: analíticas desde stats mensuales, no del ring ni JSON.
  const reviews = buildReviewAnalyticsFromStats(
    host.getReviewCounters().filter((day) => day.date.startsWith(String(year))),
    statsReferenceForYear(year),
    year
  );
  const focus = buildFocusAnalytics(
    host.getFocusDays().filter((day) => day.date.startsWith(String(year))),
    reference
  );

  panel.replaceChildren();
  const header = document.createElement("div");
  header.className = "mobile-stats-header";
  const previous = document.createElement("button");
  previous.type = "button";
  previous.className = "mobile-page-button";
  previous.innerHTML = MOBILE_ICONS.arrowLeft;
  previous.setAttribute("aria-label", "Año anterior");
  previous.addEventListener("click", () => {
    host.setYear(year - 1);
    host.rerender(panel);
  });
  const label = document.createElement("strong");
  label.textContent = String(year);
  const next = document.createElement("button");
  next.type = "button";
  next.className = "mobile-page-button";
  next.innerHTML = MOBILE_ICONS.arrowRight;
  next.setAttribute("aria-label", "Año siguiente");
  next.addEventListener("click", () => {
    host.setYear(year + 1);
    host.rerender(panel);
  });
  header.append(previous, label, next);

  const metrics = document.createElement("div");
  metrics.className = "mobile-stats-metrics";
  ([
    ["Repasos", reviews.totalReviews],
    ["Días activos", reviews.activeDays30],
    ["Racha actual", reviews.currentStreak],
    ["Racha más larga", reviews.longestStreak],
    ["Minutos de enfoque", Math.floor(focus.totalSeconds / 60)],
    ["Sesiones", focus.sessions],
  ] as const).forEach(([title, value]) => {
    const card = document.createElement("div");
    card.className = "mobile-stats-metric";
    const name = document.createElement("span");
    name.textContent = translate(title);
    const number = document.createElement("strong");
    number.textContent = String(value);
    card.append(name, number);
    metrics.appendChild(card);
  });

  const monthLabels = Array.from({ length: 12 }, (_value, index) =>
    new Intl.DateTimeFormat("es", { month: "short" }).format(new Date(year, index, 1))
  );
  const weekdayLabels = ["D", "L", "M", "X", "J", "V", "S"];
  const bucketHours = (values: number[]) =>
    Array.from({ length: 6 }, (_value, index) =>
      values.slice(index * 4, index * 4 + 4).reduce((sum, value) => sum + value, 0)
    );
  const hourLabels = Array.from(
    { length: 6 },
    (_value, index) =>
      `${String(index * 4).padStart(2, "0")}–${String(index * 4 + 3).padStart(2, "0")}`
  );

  const charts = document.createElement("div");
  charts.className = "mobile-stats-charts";
  ([
    ["Repasos por día de la semana", reviews.weekdayCounts, weekdayLabels, (v: number) => String(v)],
    ["Repasos por mes", reviews.monthCounts, monthLabels, (v: number) => String(v)],
    ["Repasos por franja horaria", bucketHours(reviews.hourCounts), hourLabels, (v: number) => String(v)],
    ["Enfoque por mes", focus.monthMinutes, monthLabels, (v: number) => `${Math.round(v)}m`],
    ["Enfoque por franja horaria", bucketHours(focus.hourMinutes), hourLabels, (v: number) => `${Math.round(v)}m`],
  ] as const).forEach(([title, values, labels, format]) => {
    const card = document.createElement("section");
    card.className = "mobile-stats-chart";
    const heading = document.createElement("h3");
    heading.textContent = translate(title);
    const bars = document.createElement("div");
    bars.className = "stats-bars";
    renderStatsChart(bars, [...values], [...labels], format);
    card.append(heading, bars);
    charts.appendChild(card);
  });

  panel.append(header, metrics, charts);
}
