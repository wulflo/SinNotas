// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from "vitest";
import type { ReviewStatsDay } from "../editor/review-stats";
import { localDateKey } from "../editor/local-date";
import { configureReviewActivityPanel, renderFlashcardHeatmap } from "./review-activity-panel";

const today = localDateKey();
const counter: ReviewStatsDay = {
  date: today,
  deviceId: "dev-test",
  applied: 3,
  undone: 0,
  hours: Array.from({ length: 24 }, (_value, hour) =>
    hour === 9 ? { applied: 3, undone: 0 } : { applied: 0, undone: 0 }
  ),
};

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = `
    <select id="flashcard-heatmap-year-setting"></select>
    <div id="flashcard-heatmap-grid"></div>
    <span id="flashcard-heatmap-total"></span>
  `;
  configureReviewActivityPanel({ getReviewCounters: () => [counter] });
});

describe("actividad del repaso (quipu)", () => {
  it("pinta el quipu del año con los días estudiados", () => {
    renderFlashcardHeatmap();
    const grid = document.getElementById("flashcard-heatmap-grid")!;
    expect(grid.querySelector("svg.heatmap-quipu")).not.toBeNull();
    expect(grid.querySelector(".heatmap-quipu-knot")).not.toBeNull();
    expect(grid.getAttribute("aria-label")).toContain(String(new Date().getFullYear()));
    expect(document.getElementById("flashcard-heatmap-total")?.textContent).toBe("1 días");
  });

  it("ofrece los años del historial y guarda el elegido", () => {
    renderFlashcardHeatmap();
    const select = document.getElementById("flashcard-heatmap-year-setting") as HTMLSelectElement;
    // La ventana móvil de 365 días puede tocar uno o dos años naturales según
    // la fecha (el 31 de diciembre de un año común la ventana inclusiva empieza
    // el 1 de enero): el selector ofrece al menos el año actual.
    expect(select.options.length).toBeGreaterThanOrEqual(1);
    const targetIndex = select.options.length > 1 ? 1 : 0;
    select.value = select.options[targetIndex].value;
    select.dispatchEvent(new Event("change"));
    const saved = JSON.parse(localStorage.getItem("sinnotas-flashcard-heatmap-settings") || "{}");
    expect(saved.year).toBe(Number(select.value));
  });
});
