// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import type { ReviewStatsDay } from "../editor/review-stats";
import {
  configureFocusPanel,
  getStatsYear,
  renderFocusStatistics,
  setFocusTotalMinutes,
  type FocusPanelHost,
} from "./focus-panel";

const statsMarkup = `
  <div id="settings-dropdown-menu">
    <button data-focus-settings-section="pomodoro" aria-selected="true">Pomodoro</button>
    <button data-focus-settings-section="statistics" aria-selected="false">Estadísticas</button>
    <div data-focus-settings-content="pomodoro"></div>
    <div data-focus-settings-content="statistics" hidden></div>
  </div>
  <button id="stats-year-prev"></button>
  <button id="stats-year-next"></button>
  <strong id="stats-year-label"></strong>
  <strong id="stat-reviews-total"></strong>
  <strong id="stat-streak-current"></strong>
  <strong id="stat-streak-longest"></strong>
  <strong id="stat-active-days"></strong>
  <strong id="stat-focus-total"></strong>
  <strong id="stat-focus-month"></strong>
  <strong id="stat-focus-week"></strong>
  <strong id="stat-focus-sessions"></strong>
  <span id="focus-total-minutes"></span>
  <div id="chart-review-weekdays"></div>
  <div id="chart-review-months"></div>
  <div id="chart-review-hours"></div>
  <div id="chart-focus-months"></div>
  <div id="chart-focus-hours"></div>
`;

let reviewCounters: ReviewStatsDay[] = [];
const host = {
  getSettingsMenu: () => document.getElementById("settings-dropdown-menu") as HTMLElement,
  getReviewCounters: () => reviewCounters,
  loadFocusDays: vi.fn(async (): Promise<readonly FocusStatsDay[]> => []),
};

const text = (id: string): string => document.getElementById(id)?.textContent ?? "";

beforeAll(() => {
  localStorage.clear();
  document.body.innerHTML = statsMarkup;
  configureFocusPanel(host as unknown as FocusPanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  reviewCounters = [];
});

describe("panel Enfoque", () => {
  it("la subsección Estadísticas se muestra y carga el año visible", () => {
    document.querySelector<HTMLButtonElement>('[data-focus-settings-section="statistics"]')?.click();
    expect((document.querySelector('[data-focus-settings-content="statistics"]') as HTMLElement).hidden).toBe(false);
    expect((document.querySelector('[data-focus-settings-content="pomodoro"]') as HTMLElement).hidden).toBe(true);
    expect(host.loadFocusDays).toHaveBeenCalledWith(getStatsYear());
  });

  it("pinta el año y los totales de repaso del año visible", () => {
    const year = getStatsYear();
    reviewCounters = [{
      date: `${year}-03-01`,
      deviceId: "dev-test",
      applied: 4,
      undone: 0,
      hours: Array.from({ length: 24 }, (_value, hour) =>
        hour === 10 ? { applied: 4, undone: 0 } : { applied: 0, undone: 0 }
      ),
    } as ReviewStatsDay];
    renderFocusStatistics();
    expect(text("stats-year-label")).toBe(String(year));
    expect(text("stat-reviews-total")).toBe("4");
  });

  it("navega al año anterior y lo recarga", async () => {
    const year = getStatsYear();
    document.getElementById("stats-year-prev")?.click();
    await vi.waitFor(() => expect(host.loadFocusDays).toHaveBeenCalledWith(year - 1));
    expect(text("stats-year-label")).toBe(String(year - 1));
    document.getElementById("stats-year-next")?.click();
    await vi.waitFor(() => expect(text("stats-year-label")).toBe(String(year)));
  });

  it("actualiza los minutos de enfoque de la cabecera", () => {
    setFocusTotalMinutes(125);
    expect(text("focus-total-minutes")).toBe("2");
  });
});
