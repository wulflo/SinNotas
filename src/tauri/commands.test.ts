import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import {
  deletePageCmd,
  fetchRemoteImageCmd,
  findBacklinksCmd,
  findBacklinksPageCmd,
  readFlashcardDecksCmd,
  readNoteSnapshotsCmd,
  readPagesCachedCmd,
  readReviewIndexCmd,
  readReviewProgressCmd,
  rebuildReviewIndexCmd,
  renamePageCmd,
  restoreSnapshotCmd,
  savePageCmd,
  clearReviewProgressCmd,
  clearFocusLogCmd,
  clearFocusScopeCmd,
  clearReviewScopeCmd,
  purgeReviewRingCardsCmd,
  readFocusLogCmd,
  readFocusStatsCmd,
  readPomodoroStateCmd,
  readReviewRingCmd,
  readReviewStatsCmd,
  writeFocusLogCmd,
  writeFocusStatsCmd,
  writePomodoroStateCmd,
  writeReviewRingCmd,
  writeReviewStatsCmd,
  writeFlashcardDecksCmd,
  writePageRevisionsCmd,
  writeReviewOrphansCmd,
  writeReviewProgressCmd,
} from "./commands";

describe("adaptador tipado de comandos Tauri", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    invokeMock.mockResolvedValue([]);
  });

  it("fetchRemoteImageCmd envía source y normaliza el payload", async () => {
    invokeMock.mockResolvedValueOnce({ bytes: [1, 2, 3], content_type: "image/png" });
    const result = await fetchRemoteImageCmd("https://example.com/a.png");
    expect(invokeMock).toHaveBeenCalledWith("fetch_remote_image", {
      source: "https://example.com/a.png",
    });
    expect(result).toEqual({ bytes: [1, 2, 3], contentType: "image/png" });
  });

  it("savePageCmd envía filePath, blocks y frontmatter", async () => {
    const blocks = [{ id: "b-1", type: "text" as const, content: "hola", children: [] }];
    await savePageCmd({ filePath: "pages/A.md", blocks });
    expect(invokeMock).toHaveBeenCalledWith("save_page", {
      filePath: "pages/A.md",
      blocks,
      frontmatter: [],
    });
  });

  it("rechaza en dev un argumento ausente antes de invocar", () => {
    expect(() => savePageCmd({ blocks: [], filePath: undefined as unknown as string })).toThrow(
      'falta el argumento "filePath"'
    );
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("readPagesCachedCmd pasa la lista de rutas", async () => {
    await readPagesCachedCmd(["pages/A.md"]);
    expect(invokeMock).toHaveBeenCalledWith("read_pages_cached", { paths: ["pages/A.md"] });
  });

  it("writePageRevisionsCmd y deletePageCmd usan filePath", async () => {
    await writePageRevisionsCmd("pages/A.md", []);
    await deletePageCmd("pages/A.md");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "write_page_revisions", {
      filePath: "pages/A.md",
      revisions: [],
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "delete_page", { filePath: "pages/A.md" });
  });

  it("renamePageCmd usa oldPath y newPath", async () => {
    await renamePageCmd("pages/A.md", "pages/B.md");
    expect(invokeMock).toHaveBeenCalledWith("rename_page", {
      oldPath: "pages/A.md",
      newPath: "pages/B.md",
    });
  });

  it("readNoteSnapshotsCmd y restoreSnapshotCmd respetan snapshotId", async () => {
    await readNoteSnapshotsCmd("pages/A.md");
    await restoreSnapshotCmd("pages/A.md", "rev-1");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "restore_snapshot", {
      filePath: "pages/A.md",
      snapshotId: "rev-1",
    });
  });

  it("findBacklinksPageCmd envía offset/limit y normaliza la ventana", async () => {
    invokeMock.mockResolvedValueOnce({ items: [{ sourcePage: "C", lineNumber: 2 }], total: 7 });
    const page = await findBacklinksPageCmd("C", 10, 25);
    expect(invokeMock).toHaveBeenCalledWith("find_backlinks_page", {
      pageTitle: "C",
      offset: 10,
      limit: 25,
    });
    expect(page.total).toBe(7);
    expect(page.items[0]).toEqual({ source_page: "C", source_path: "", line_number: 2, snippet: "" });
  });

  it("findBacklinksCmd normaliza snake_case y camelCase al tipo único", async () => {
    invokeMock.mockResolvedValueOnce([
      { source_page: "A", source_path: "pages/A.md", line_number: 3, snippet: "x" },
      { sourcePage: "B", sourcePath: "pages/B.md", lineNumber: 4, snippet: "y" },
    ]);
    const result = await findBacklinksCmd("C");
    expect(invokeMock).toHaveBeenCalledWith("find_backlinks", { pageTitle: "C" });
    expect(result).toEqual([
      { source_page: "A", source_path: "pages/A.md", line_number: 3, snippet: "x" },
      { source_page: "B", source_path: "pages/B.md", line_number: 4, snippet: "y" },
    ]);
  });

  it("progreso, rescate y mazos usan el argumento contents", async () => {
    await writeReviewProgressCmd("{}");
    await writeReviewOrphansCmd("{}");
    await writeFlashcardDecksCmd("{}");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "write_review_progress", { contents: "{}" });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "write_review_orphans", { contents: "{}" });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "write_flashcard_decks", { contents: "{}" });
  });

  it("el registro de enfoque usa sus propios comandos", async () => {
    await writeFocusLogCmd("{}");
    await readFocusLogCmd();
    await clearFocusLogCmd();
    expect(invokeMock).toHaveBeenNthCalledWith(1, "write_focus_log", { contents: "{}" });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "read_focus_log_all");
    expect(invokeMock).toHaveBeenNthCalledWith(3, "clear_focus_log");
  });

  it("índice derivado de repasos envía deviceId opcional", async () => {
    invokeMock.mockResolvedValueOnce(null);
    await readReviewIndexCmd("dev-1");
    await rebuildReviewIndexCmd();
    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_review_index", { deviceId: "dev-1" });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "rebuild_review_index", { deviceId: null });
  });

  it("lecturas y borrado de progreso/mazos no envían argumentos", async () => {
    await readReviewProgressCmd();
    await readFlashcardDecksCmd();
    await clearReviewProgressCmd();
    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_review_progress_all");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "read_flashcard_decks");
    expect(invokeMock).toHaveBeenNthCalledWith(3, "clear_review_progress");
  });

  it("las estadísticas y el ring de repasos usan comandos propios", async () => {
    await readReviewStatsCmd();
    await writeReviewStatsCmd("stats");
    await readReviewRingCmd();
    await writeReviewRingCmd("ring");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_review_stats");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "write_review_stats", { contents: "stats" });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "read_review_ring");
    expect(invokeMock).toHaveBeenNthCalledWith(4, "write_review_ring", { contents: "ring" });
  });

  it("borrado por ámbito, purga y Pomodoro envían argumentos exactos", async () => {
    await clearReviewScopeCmd("current", 2026);
    await purgeReviewRingCardsCmd(["fc-a", "fc-b"]);
    await readFocusStatsCmd();
    await writeFocusStatsCmd("focus");
    await clearFocusScopeCmd("previous", 2025);
    await readPomodoroStateCmd();
    await writePomodoroStateCmd("state");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "clear_review_scope", {
      scope: "current",
      year: 2026,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "purge_review_ring_cards", {
      cardIds: ["fc-a", "fc-b"],
    });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "read_focus_stats");
    expect(invokeMock).toHaveBeenNthCalledWith(4, "write_focus_stats", { contents: "focus" });
    expect(invokeMock).toHaveBeenNthCalledWith(5, "clear_focus_scope", {
      scope: "previous",
      year: 2025,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(6, "read_pomodoro_state");
    expect(invokeMock).toHaveBeenNthCalledWith(7, "write_pomodoro_state", { contents: "state" });
  });
});
