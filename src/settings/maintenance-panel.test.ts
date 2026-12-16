// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { configureMaintenancePanel, type MaintenancePanelHost } from "./maintenance-panel";

const host = {
  isTauri: vi.fn(() => true),
  confirmAction: vi.fn(async () => true),
  invoke: vi.fn(async () => 0),
  getActiveRootPath: vi.fn(() => "/vault"),
  getCurrentPagePath: vi.fn(() => "/vault/Nota.md"),
  refreshSavedPanel: vi.fn(async () => {}),
  refreshSnapshotState: vi.fn(async () => {}),
  refreshHistorySnapshots: vi.fn(async () => {}),
  reloadReviewProgress: vi.fn(async () => {}),
  loadPomodoroStore: vi.fn(async () => {}),
  renderFocusStatistics: vi.fn(),
  renderFlashcardHeatmap: vi.fn(),
  reloadApp: vi.fn(),
  showToast: vi.fn(),
};

beforeAll(() => {
  document.body.innerHTML = `
    <button id="btn-delete-all-snapshots"></button>
    <button id="btn-detect-progress-corruption"></button>
    <button id="btn-repair-progress-corruption"></button>
    <p id="progress-maintenance-status"></p>
    <button id="btn-reload-app"></button>
  `;
  configureMaintenancePanel(host as unknown as MaintenancePanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  host.isTauri.mockReturnValue(true);
  host.confirmAction.mockResolvedValue(true);
});

describe("mantenimiento de Avanzado", () => {
  it("avisa y no borra snapshots fuera de Tauri", () => {
    host.isTauri.mockReturnValue(false);
    document.getElementById("btn-delete-all-snapshots")?.click();
    expect(host.confirmAction).not.toHaveBeenCalled();
    expect(host.invoke).not.toHaveBeenCalled();
    expect(host.showToast).toHaveBeenCalled();
  });

  it("borra todos los snapshots tras confirmar y refresca las vistas", async () => {
    document.getElementById("btn-delete-all-snapshots")?.click();
    await vi.waitFor(() => expect(host.invoke).toHaveBeenCalledWith("delete_all_snapshots"));
    expect(host.refreshSavedPanel).toHaveBeenCalled();
    expect(host.refreshSnapshotState).toHaveBeenCalled();
    expect(host.refreshHistorySnapshots).toHaveBeenCalled();
  });

  it("recarga la interfaz solo si se confirma", () => {
    host.confirmAction.mockResolvedValue(false);
    document.getElementById("btn-reload-app")?.click();
    expect(host.reloadApp).not.toHaveBeenCalled();
  });
});
