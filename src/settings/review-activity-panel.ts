/**
 * Sección «Actividad del repaso» de Ajustes → Flashcards: selector de año y
 * quipu de nudos semanales teñido por los días estudiados.
 *
 * Se extrajo de `desktop.ts`; el host solo aporta los contadores de repaso.
 */
import { translate } from "../i18n";
import type { ReviewStatsDay } from "../editor/review-stats";
import { localDateKey } from "../editor/local-date";
import {
  buildReviewHeatmapQuipuFromMonths,
  buildReviewHeatmapYearFromStats,
  defaultHeatmapStart,
} from "../views/review-heatmap";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";

export interface ReviewActivityPanelHost {
  /** Contadores de repaso en memoria (día a día). */
  getReviewCounters(): ReviewStatsDay[];
}

let host: ReviewActivityPanelHost | null = null;

function getHost(): ReviewActivityPanelHost {
  if (!host) throw new Error("review-activity-panel: falta configureReviewActivityPanel()");
  return host;
}

const flashcardHeatmapSettingsKey = "sinnotas-flashcard-heatmap-settings";
/** Año completo que muestra el quipu (de enero a diciembre). */
let flashcardHeatmapYear = Number(localDateKey().slice(0, 4));

let heatmapGrid: HTMLDivElement | null = null;
let heatmapTotal: HTMLElement | null = null;
let heatmapYearSelect: HTMLSelectElement | null = null;

function saveFlashcardHeatmapSettings(): void {
  localStorage.setItem(flashcardHeatmapSettingsKey, JSON.stringify({
    year: flashcardHeatmapYear,
  }));
}

export function configureReviewActivityPanel(next: ReviewActivityPanelHost): void {
  host = next;
  heatmapGrid = document.getElementById("flashcard-heatmap-grid") as HTMLDivElement | null;
  heatmapTotal = document.getElementById("flashcard-heatmap-total") as HTMLElement | null;
  heatmapYearSelect = document.getElementById("flashcard-heatmap-year-setting") as HTMLSelectElement | null;

  try {
    const savedHeatmapSettings = JSON.parse(localStorage.getItem(flashcardHeatmapSettingsKey) || "null") as {
      year?: unknown;
      startDate?: unknown;
    } | null;
    if (savedHeatmapSettings && Number.isInteger(savedHeatmapSettings.year)) {
      flashcardHeatmapYear = savedHeatmapSettings.year as number;
    } else if (
      typeof savedHeatmapSettings?.startDate === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(savedHeatmapSettings.startDate)
    ) {
      // Migración: la versión anterior guardaba una fecha de inicio.
      flashcardHeatmapYear = Number(savedHeatmapSettings.startDate.slice(0, 4));
    }
  } catch {
    localStorage.removeItem(flashcardHeatmapSettingsKey);
  }

  heatmapYearSelect?.addEventListener("change", () => {
    flashcardHeatmapYear =
      Number(heatmapYearSelect!.value) ||
      Number(localDateKey().slice(0, 4));
    saveFlashcardHeatmapSettings();
    renderFlashcardHeatmap();
  });
  if (heatmapYearSelect) migrateSelect(heatmapYearSelect);
}

export function renderFlashcardHeatmap(): void {
  if (!heatmapGrid || !heatmapYearSelect) return;
  const today = localDateKey();
  const currentYear = Number(today.slice(0, 4));
  const earliestYear = Number(defaultHeatmapStart(today, 365).slice(0, 4));
  if (
    !Number.isInteger(flashcardHeatmapYear) ||
    flashcardHeatmapYear < earliestYear ||
    flashcardHeatmapYear > currentYear
  ) {
    flashcardHeatmapYear = currentYear;
  }
  // El historial conserva hasta un año: se ofrecen esos años, del más reciente
  // al más antiguo. Cada opción es el año completo (enero–diciembre).
  const years = Array.from(
    { length: currentYear - earliestYear + 1 },
    (_value, index) => currentYear - index
  );
  const yearsKey = years.join(",");
  if (heatmapYearSelect.dataset.years !== yearsKey) {
    heatmapYearSelect.dataset.years = yearsKey;
    heatmapYearSelect.replaceChildren(
      ...years.map((year) => {
        const option = document.createElement("option");
        option.value = String(year);
        option.textContent = String(year);
        return option;
      })
    );
  }
  heatmapYearSelect.value = String(flashcardHeatmapYear);
  syncCustomSelect(heatmapYearSelect);

  // Quipu colgante: cordel horizontal arriba y doce hilos verticales con un
  // nudo por semana, teñido con el acento según los días estudiados.
  const startDate = `${flashcardHeatmapYear}-01-01`;
  const endDate = `${flashcardHeatmapYear}-12-31`;
  const months = buildReviewHeatmapYearFromStats(
    getHost().getReviewCounters(),
    startDate,
    endDate
  );
  const quipu = buildReviewHeatmapQuipuFromMonths(months);
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 260 180");
  svg.classList.add("heatmap-quipu");

  heatmapGrid.replaceChildren();

  const spine = document.createElementNS(svgNS, "path");
  spine.setAttribute("d", "M 12 20 L 248 20");
  spine.classList.add("heatmap-quipu-spine");
  svg.appendChild(spine);

  let daysStudied = 0;
  quipu.threads.forEach((thread) => {
    // El hilo se dibuja solo entre nudos: así no se ve atravesando su interior.
    const halfHeight = quipu.knotSize.height / 2;
    const gaps: Array<[number, number]> = [];
    if (thread.knots.length > 0) {
      gaps.push([20, thread.knots[0].y - halfHeight]);
      for (let i = 1; i < thread.knots.length; i += 1) {
        gaps.push([thread.knots[i - 1].y + halfHeight, thread.knots[i].y - halfHeight]);
      }
    }
    gaps.forEach(([fromY, toY]) => {
      if (toY <= fromY) return;
      const segment = document.createElementNS(svgNS, "path");
      segment.setAttribute("d", `M ${thread.x} ${fromY.toFixed(2)} L ${thread.x} ${toY.toFixed(2)}`);
      segment.classList.add("heatmap-quipu-cord");
      svg.appendChild(segment);
    });

    const anchor = document.createElementNS(svgNS, "circle");
    anchor.setAttribute("cx", String(thread.x));
    anchor.setAttribute("cy", "20");
    anchor.setAttribute("r", "1.6");
    anchor.classList.add("heatmap-quipu-anchor");
    svg.appendChild(anchor);

    thread.knots.forEach((knot) => {
      daysStudied += knot.daysStudied;
      const group = document.createElementNS(svgNS, "g");
      group.classList.add("heatmap-quipu-knot");

      const { width, height, radius } = quipu.knotSize;
      const ring = document.createElementNS(svgNS, "rect");
      ring.setAttribute("x", (knot.x - width / 2).toFixed(2));
      ring.setAttribute("y", (knot.y - height / 2).toFixed(2));
      ring.setAttribute("width", String(width));
      ring.setAttribute("height", String(height));
      ring.setAttribute("rx", String(radius));
      ring.classList.add("heatmap-quipu-knot-ring");
      const title = document.createElementNS(svgNS, "title");
      title.textContent = `${knot.weekStart}: ${knot.daysStudied}/7 ${translate("días con repasos")}`;
      ring.appendChild(title);
      group.appendChild(ring);

      // El nudo nace vacío y se llena desde el centro con el acento.
      const fill = document.createElementNS(svgNS, "rect");
      fill.setAttribute("x", (knot.x - (width * knot.intensity) / 2).toFixed(2));
      fill.setAttribute("y", (knot.y - (height * knot.intensity) / 2).toFixed(2));
      fill.setAttribute("width", (width * knot.intensity).toFixed(2));
      fill.setAttribute("height", (height * knot.intensity).toFixed(2));
      fill.setAttribute("rx", String(radius));
      fill.classList.add("heatmap-quipu-knot-fill");
      group.appendChild(fill);

      svg.appendChild(group);
    });
  });
  heatmapGrid.appendChild(svg);
  // El badge cuenta días con actividad, no repasos: miles de repasos pueden
  // concentrarse en pocos días y el número dejaría de ser informativo.
  if (heatmapTotal) heatmapTotal.textContent = `${daysStudied} ${translate("días")}`;
  heatmapGrid.setAttribute(
    "aria-label",
    `${daysStudied} ${translate("días")} · ${flashcardHeatmapYear}`
  );
}
