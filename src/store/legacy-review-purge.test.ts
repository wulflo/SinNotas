// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach } from "vitest";
import { removeLegacyReviewLogBlock, purgeLegacyReviewLogsOnce, LEGACY_REVIEW_PURGE_FLAG } from "./legacy-review-purge";
import type { PageData, BlockNode } from "../types";

const MARKER_OPEN = "<!-- SINNOTAS-REVIEW-LOG:v1";
const CLOSE = "-->";

function block(content: string): BlockNode {
  return { id: "b-1", content, children: [], type: "text" } as unknown as BlockNode;
}

function page(content: string): PageData {
  return { id: "p-1", title: "Nota", path: "Nota.md", blocks: [block(content)], frontmatter: [] } as unknown as PageData;
}

describe("removeLegacyReviewLogBlock", () => {
  it("bloque eliminado y resto intacto", () => {
    const content = `Frontmatter\n\nPregunta #card\ncard-s:: 2.5\n${MARKER_OPEN}\n{"id":"x"}\n${CLOSE}\nRespuesta`;
    const out = removeLegacyReviewLogBlock(content);
    expect(out).not.toContain("SINNOTAS-REVIEW-LOG");
    expect(out).toContain("card-s:: 2.5");
    expect(out).toContain("Respuesta");
    expect(out).toContain("Pregunta #card");
  });

  it("CRLF/BOM conservados", () => {
    const content = `\uFEFFPregunta #card\r\ncard-s:: 2.5\r\n${MARKER_OPEN}\r\n{"id":"x"}\r\n${CLOSE}\r\nRespuesta`;
    const out = removeLegacyReviewLogBlock(content);
    expect(out.startsWith("\uFEFF")).toBe(true);
    expect(out).toContain("\r\n");
    expect(out).not.toContain("\n\n");
    expect(out).not.toContain("SINNOTAS-REVIEW-LOG");
    expect(out).toContain("Respuesta");
  });

  it("idempotente", () => {
    const content = `Pregunta #card\n${MARKER_OPEN}\n{"id":"x"}\n${CLOSE}\nRespuesta`;
    const once = removeLegacyReviewLogBlock(content);
    expect(removeLegacyReviewLogBlock(once)).toBe(once);
  });

  it("no toca notas sin bloque", () => {
    const content = `Pregunta #card\ncard-s:: 2.5\nRespuesta`;
    expect(removeLegacyReviewLogBlock(content)).toBe(content);
  });

  it("frontmatter y propiedades FSRS intactas", () => {
    const content = `---\nid: x\n---\nPregunta #card\ndue-date:: 2026-12-04\n${MARKER_OPEN}\n{"id":"x"}\n${CLOSE}\ncard-s:: 2.5`;
    const out = removeLegacyReviewLogBlock(content);
    expect(out).toContain("---\nid: x\n---");
    expect(out).toContain("due-date:: 2026-12-04");
    expect(out).toContain("card-s:: 2.5");
  });
});

describe("purgeLegacyReviewLogsOnce", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("web: recorre páginas, quita bloque, guarda, sin backup; flag por bóveda", async () => {
    const p = page(`Pregunta #card\n${MARKER_OPEN}\n{"id":"x"}\n${CLOSE}\nRespuesta`);
    const savePage = vi.fn(async () => undefined);
    const first = await purgeLegacyReviewLogsOnce({ rootPath: "local", pages: [p], savePage, tauri: false });
    expect(first.ran).toBe(true);
    expect(savePage).toHaveBeenCalled();
    expect(p.blocks[0].content).not.toContain("SINNOTAS-REVIEW-LOG");
    expect(localStorage.getItem(`${LEGACY_REVIEW_PURGE_FLAG}:local`)).toBe("1");

    // Segunda vez no repetir.
    const savePage2 = vi.fn(async () => undefined);
    const second = await purgeLegacyReviewLogsOnce({ rootPath: "local", pages: [p], savePage: savePage2, tauri: false });
    expect(second.ran).toBe(false);
    expect(savePage2).not.toHaveBeenCalled();
  });
});
