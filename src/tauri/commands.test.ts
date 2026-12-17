import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({ invokeMock: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import {
  deletePageCmd,
  fetchRemoteImageCmd,
  findBacklinksCmd,
  findBacklinksPageCmd,
  readFlashcardDeckFilesCmd,
  readNoteSnapshotsCmd,
  readPagesCachedCmd,
  renamePageCmd,
  restoreSnapshotCmd,
  savePageCmd,
  clearFocusScopeCmd,
  clearReviewScopeCmd,
  clearReviewStatsScopeCmd,
  readFocusStatsCmd,
  readPomodoroStateCmd,
  readReviewRingCmd,
  readReviewStatsCmd,
  writeFocusStatsCmd,
  writePomodoroStateCmd,
  readReviewRingCacheCmd,
  writeReviewRingCacheCmd,
  writeReviewStatsCmd,
  writeFlashcardDeckFileCmd,
  writePageRevisionsCmd,
  loadFocusStatsMonthlyCmd,
  loadReviewStatsMonthlyCmd,
  purgeObsoleteInternalPathsCmd,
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

  it("los mazos por archivo envían id y contenido", async () => {
    await writeFlashcardDeckFileCmd("deck-1", "{}");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "write_flashcard_deck_file", {
      deckId: "deck-1",
      contents: "{}",
    });
  });

  it("la lectura de mazos no envían argumentos", async () => {
    invokeMock.mockResolvedValueOnce([]);
    await readFlashcardDeckFilesCmd();
    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_flashcard_deck_files");
  });

  it("las estadísticas van a la bóveda y el ring a su caché local", async () => {
    await readReviewStatsCmd();
    await writeReviewStatsCmd("stats", 2026, 12);
    await readReviewRingCmd();
    await readReviewRingCacheCmd();
    await writeReviewRingCacheCmd("ring");
    expect(invokeMock).toHaveBeenNthCalledWith(1, "read_review_stats");
    expect(invokeMock).toHaveBeenNthCalledWith(2, "write_review_stats", {
      contents: "stats",
      year: 2026,
      month: 12,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "read_review_ring");
    expect(invokeMock).toHaveBeenNthCalledWith(4, "read_review_ring_cache");
    expect(invokeMock).toHaveBeenNthCalledWith(5, "write_review_ring_cache", {
      contents: "ring",
    });
  });

  it("borrado por ámbito y Pomodoro envían argumentos exactos", async () => {
    await clearReviewScopeCmd("current", 2026);
    await clearReviewStatsScopeCmd("all", 2026);
    await readFocusStatsCmd();
    await writeFocusStatsCmd("focus", 2026, 12);
    await clearFocusScopeCmd("previous", 2025);
    await readPomodoroStateCmd();
    await writePomodoroStateCmd("state");
    await purgeObsoleteInternalPathsCmd();
    expect(invokeMock).toHaveBeenNthCalledWith(1, "clear_review_scope", {
      scope: "current",
      year: 2026,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "clear_review_stats_scope", {
      scope: "all",
      year: 2026,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(3, "read_focus_stats");
    expect(invokeMock).toHaveBeenNthCalledWith(4, "write_focus_stats", {
      contents: "focus",
      year: 2026,
      month: 12,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(5, "clear_focus_scope", {
      scope: "previous",
      year: 2025,
    });
    expect(invokeMock).toHaveBeenNthCalledWith(6, "read_pomodoro_state");
    expect(invokeMock).toHaveBeenNthCalledWith(7, "write_pomodoro_state", { contents: "state" });
    expect(invokeMock).toHaveBeenNthCalledWith(8, "purge_obsolete_internal_paths");
  });


describe("comandos mensuais de carga", () => {
  beforeEach(() => invokeMock.mockReset().mockResolvedValue("ok"));

  it("chama os 2 comandos Rust de carga com argumentos corretos", async () => {
    await loadFocusStatsMonthlyCmd(2026, 1);
    await loadReviewStatsMonthlyCmd(2026, 2);

    expect(invokeMock).toHaveBeenNthCalledWith(1, "load_focus_stats_monthly", { year: 2026, month: 1 });
    expect(invokeMock).toHaveBeenNthCalledWith(2, "load_review_stats_monthly", { year: 2026, month: 2 });
  });
});
});
