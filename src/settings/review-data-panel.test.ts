// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import { showToast } from "../ui/toast";
import { configureReviewDataPanel, type ReviewDataPanelHost } from "./review-data-panel";

vi.mock("../ui/toast", () => ({ showToast: vi.fn() }));

const host = {
  confirmAction: vi.fn(async () => true),
  confirmLogDeletion: vi.fn(async () => "all" as "all" | "year" | "previous" | null),
  executeLogDeletion: vi.fn(async () => {}),
  clearReviewStats: vi.fn(async () => {}),
  clearFocusScope: vi.fn(async () => {}),
  getFocusStatsDays: vi.fn((): readonly FocusStatsDay[] => [{ date: "2026-01-02" } as FocusStatsDay]),
  setFocusStatsEntries: vi.fn(),
  getStatsYear: vi.fn(() => 2026),
  renderFocusStatistics: vi.fn(),
  renderFlashcardHeatmap: vi.fn(),
  updateReviewHistoryButtons: vi.fn(),
};

beforeAll(() => {
  document.body.innerHTML = `
    <button id="btn-clear-flashcard-stats"></button>
    <button id="btn-clear-review-log"></button>
    <button id="btn-clear-focus-log"></button>
  `;
  configureReviewDataPanel(host as unknown as ReviewDataPanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  host.confirmAction.mockResolvedValue(true);
  host.confirmLogDeletion.mockResolvedValue("all");
});

describe("datos de repaso", () => {
  it("borra las estadísticas tras confirmar y refresca las vistas", async () => {
    document.getElementById("btn-clear-flashcard-stats")?.click();
    await vi.waitFor(() => expect(host.clearReviewStats).toHaveBeenCalled());
    expect(host.renderFocusStatistics).toHaveBeenCalled();
    expect(host.renderFlashcardHeatmap).toHaveBeenCalled();
    expect(host.updateReviewHistoryButtons).toHaveBeenCalled();
    expect(showToast).toHaveBeenCalled();
  });

  it("no borra nada si se cancela", async () => {
    host.confirmAction.mockResolvedValue(false);
    document.getElementById("btn-clear-flashcard-stats")?.click();
    await vi.waitFor(() => expect(host.confirmAction).toHaveBeenCalled());
    expect(host.clearReviewStats).not.toHaveBeenCalled();
  });

  it("borra el historial de repasos del ámbito elegido", async () => {
    document.getElementById("btn-clear-review-log")?.click();
    await vi.waitFor(() =>
      expect(host.executeLogDeletion).toHaveBeenCalledWith("all", new Date().getFullYear())
    );
    expect(host.renderFlashcardHeatmap).toHaveBeenCalled();
  });

  it("borra los logs de enfoque y recalcula los días del año visible", async () => {
    document.getElementById("btn-clear-focus-log")?.click();
    await vi.waitFor(() => expect(host.clearFocusScope).toHaveBeenCalledWith("all"));
    expect(host.setFocusStatsEntries).toHaveBeenCalledWith([]);
    expect(host.renderFocusStatistics).toHaveBeenCalled();
  });
});
