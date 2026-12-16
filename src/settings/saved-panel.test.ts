// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData, SnapshotActiveNote } from "../types";
import { configureSavedPanel, refreshSavedPanel, type SavedPanelHost } from "./saved-panel";

const page = { id: "p1", title: "Nota", path: "/vault/Nota.md", blocks: [] } as PageData;

const host = {
  isTauri: vi.fn(() => true),
  listActiveSnapshotNotes: vi.fn(async () => [] as SnapshotActiveNote[]),
  deleteNoteSnapshots: vi.fn(async () => {}),
  getCurrentPage: vi.fn(() => page),
  refreshSnapshotState: vi.fn(async () => {}),
  refreshHistorySnapshots: vi.fn(async () => {}),
  closeSettings: vi.fn(),
  loadPage: vi.fn(),
  openHistoryModal: vi.fn(),
  confirmAction: vi.fn(async () => true),
  showToast: vi.fn(),
};

const note = (overrides: Partial<SnapshotActiveNote>): SnapshotActiveNote => ({
  notePath: "/vault/Nota.md",
  noteTitle: "Nota",
  snapshotCount: 1,
  intervalHours: 6,
  remainingMs: 3_600_000,
  ...overrides,
} as SnapshotActiveNote);

beforeAll(() => {
  document.body.innerHTML = `
    <div id="snapshot-active-notes-list"></div>
    <button id="btn-open-snapshot-history"></button>
  `;
  configureSavedPanel(host as unknown as SavedPanelHost);
});

beforeEach(() => {
  vi.clearAllMocks();
  host.isTauri.mockReturnValue(true);
  host.listActiveSnapshotNotes.mockResolvedValue([]);
  host.confirmAction.mockResolvedValue(true);
  document.getElementById("snapshot-active-notes-list")!.replaceChildren();
});

describe("panel Guardado", () => {
  it("no lista nada fuera de Tauri", async () => {
    host.isTauri.mockReturnValue(false);
    await refreshSavedPanel();
    expect(host.listActiveSnapshotNotes).not.toHaveBeenCalled();
    expect(document.getElementById("snapshot-active-notes-list")?.children.length).toBe(0);
  });

  it("muestra un aviso cuando no hay notas con snapshots", async () => {
    await refreshSavedPanel();
    expect(document.querySelector("#snapshot-active-notes-list .settings-help")?.textContent)
      .toContain("No hay notas con snapshots activos");
  });

  it("pinta una fila por nota con versión y acciones", async () => {
    host.listActiveSnapshotNotes.mockResolvedValue([note({}), note({ noteTitle: "Otra", snapshotCount: 2 })]);
    await refreshSavedPanel();
    const rows = document.querySelectorAll(".snapshot-note-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector(".snapshot-note-title")?.textContent).toBe("Nota");
    expect(rows[0].querySelector(".snapshot-note-meta")?.textContent).toContain("1 versión guardada");
    expect(rows[1].querySelector(".snapshot-note-meta")?.textContent).toContain("2 versiones guardadas");
    expect(rows[0].querySelectorAll("button")).toHaveLength(2);
  });

  it("abre el historial de una nota desde su fila", async () => {
    host.listActiveSnapshotNotes.mockResolvedValue([note({})]);
    await refreshSavedPanel();
    const [openBtn] = document.querySelectorAll<HTMLButtonElement>(".snapshot-note-actions button");
    openBtn.click();
    expect(host.closeSettings).toHaveBeenCalled();
    expect(host.loadPage).toHaveBeenCalledWith("Nota");
  });

  it("borra los snapshots de una nota tras confirmar", async () => {
    host.listActiveSnapshotNotes.mockResolvedValue([note({})]);
    await refreshSavedPanel();
    const deleteBtn = document.querySelectorAll<HTMLButtonElement>(".snapshot-note-actions button")[1];
    deleteBtn.click();
    await vi.waitFor(() => expect(host.deleteNoteSnapshots).toHaveBeenCalledWith("/vault/Nota.md"));
    expect(host.refreshSnapshotState).toHaveBeenCalled();
    expect(host.showToast).toHaveBeenCalled();
  });

  it("abre el historial de la nota actual desde el botón del panel", () => {
    document.getElementById("btn-open-snapshot-history")?.click();
    expect(host.closeSettings).toHaveBeenCalled();
    expect(host.openHistoryModal).toHaveBeenCalled();
  });
});
