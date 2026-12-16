// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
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
  getPages: vi.fn(() => [] as PageData[]),
  getCurrentPage: vi.fn(() => ({ id: "p1", title: "Nota", path: "/vault/Nota.md", blocks: [] }) as PageData),
  setCurrentPage: vi.fn(),
  savePage: vi.fn(async () => {}),
  renderEditor: vi.fn(),
  renderSidebar: vi.fn(),
  flushPendingFileOperations: vi.fn(async () => {}),
};

beforeAll(() => {
  document.body.innerHTML = `
    <button id="btn-delete-all-snapshots"></button>
    <button id="btn-detect-progress-corruption"></button>
    <button id="btn-repair-progress-corruption"></button>
    <p id="progress-maintenance-status"></p>
    <button id="btn-reload-app"></button>
    <button id="btn-clear-bullet-properties"></button>
    <button id="btn-clean-unused-attachments"></button>
    <button id="btn-clear-cache"></button>
    <p id="unused-attachments-status"></p>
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

  it("borra las propiedades de los bullets y el frontmatter conservando lo fijado", async () => {
    const page = {
      id: "p1",
      title: "Nota",
      path: "/vault/Nota.md",
      frontmatter: ["custom:: 1"],
      pinned: true,
      blocks: [{ id: "b1", type: "text", content: "Hola\nprop:: 1", children: [] }],
    } as unknown as PageData;
    host.getPages.mockReturnValue([page]);
    document.getElementById("btn-clear-bullet-properties")?.click();
    await vi.waitFor(() => expect(host.savePage).toHaveBeenCalledWith(page));
    expect(page.blocks[0].content).toBe("Hola");
    expect(page.frontmatter?.some((line) => line.includes("custom::"))).toBe(false);
    expect(host.showToast).toHaveBeenCalled();
  });

  it("no limpia adjuntos fuera de Tauri", () => {
    host.isTauri.mockReturnValue(false);
    document.getElementById("btn-clean-unused-attachments")?.click();
    expect(host.invoke).not.toHaveBeenCalled();
    expect(host.showToast).toHaveBeenCalled();
  });
});
