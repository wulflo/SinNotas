import { describe, expect, it } from "vitest";
import { REVIEW_LOG_CLOSE, REVIEW_LOG_MARKER, REVIEW_LOG_OPEN } from "../editor/review-log";
import { parseReviewLog } from "../editor/review-log";
import type { BlockNode, PageData } from "../types";
import type { ReviewProgressEvent } from "./review-progress";
import { buildReviewLogMigration, convertLegacyReviewEvent } from "./review-log-migration";

function page(id: string, title: string, path: string, content = "Pregunta #card"): PageData {
  const block: BlockNode = { id: "b-1", type: "text", content, children: [] };
  return { id, title, path, blocks: [block] };
}

function legacyEvent(overrides: Partial<ReviewProgressEvent> = {}): ReviewProgressEvent {
  return {
    id: "event-1",
    at: "2026-12-02T20:00:00.000Z",
    date: "2026-12-02",
    deviceId: "device-1",
    updatedAt: "2026-12-02T20:00:00.000Z",
    state: "applied",
    pagePath: "pages/Nota.md",
    pageTitle: "Nota",
    blockId: "b-1",
    cardId: "fc-basic-p-nota-b-1",
    cardType: "basic",
    cardFingerprint: "abc123",
    rating: 3,
    before: { stability: 1 },
    after: { stability: 2 },
    ...overrides,
  };
}

describe("migración del diario JSON al log Markdown", () => {
  it("convierte eventos sin campos dependientes del archivo", () => {
    const converted = convertLegacyReviewEvent(legacyEvent());
    expect(converted.id).toBe("event-1");
    expect(converted.cardId).toBe("fc-basic-p-nota-b-1");
    expect("pagePath" in converted).toBe(false);
    expect("pageTitle" in converted).toBe(false);
    expect("cardType" in converted).toBe(false);
  });

  it("asigna el evento a la nota por ruta y escribe el bloque", () => {
    const pages = [page("p-1", "Nota", "pages/Nota.md")];
    const result = buildReviewLogMigration(pages, [legacyEvent()]);

    expect(result.updates).toHaveLength(1);
    expect(result.orphans).toEqual([]);
    expect(result.updates[0].content).toContain(REVIEW_LOG_MARKER);
    expect(result.updates[0].content).not.toContain("pages/Nota.md");
    expect(parseReviewLog(result.updates[0].content).events).toHaveLength(1);
  });

  it("normaliza rutas con barras invertidas y mayúsculas", () => {
    const pages = [page("p-1", "Nota", "pages/Nota.md")];
    const result = buildReviewLogMigration(pages, [
      legacyEvent({ pagePath: "PAGES\\NOTA.MD", pageTitle: "Otro título" }),
    ]);
    expect(result.updates).toHaveLength(1);
    expect(result.orphans).toEqual([]);
  });

  it("cae al título con separador antiguo", () => {
    const pages = [page("p-1", "Mazo → Hijo", "pages/Mazo → Hijo.md")];
    const result = buildReviewLogMigration(pages, [
      legacyEvent({ pagePath: "no/existe.md", pageTitle: "Mazo :: Hijo" }),
    ]);
    expect(result.updates).toHaveLength(1);
    expect(result.orphans).toEqual([]);
  });

  it("dedupe contra un evento ya presente y conserva el más reciente", () => {
    const existing = convertLegacyReviewEvent(
      legacyEvent({ updatedAt: "2026-12-02T19:00:00.000Z", rating: 2 })
    );
    const withExistingLog = [
      REVIEW_LOG_OPEN,
      JSON.stringify(existing),
      REVIEW_LOG_CLOSE,
    ].join("\n");
    const pages = [page("p-1", "Nota", "pages/Nota.md", `Pregunta #card\n${withExistingLog}`)];

    const result = buildReviewLogMigration(pages, [legacyEvent({ rating: 4 })]);
    const events = parseReviewLog(result.updates[0].content).events;
    expect(events).toHaveLength(1);
    expect(events[0].rating).toBe(4);
  });

  it("separa eventos huérfanos sin intentar escribirlos en una nota", () => {
    const pages = [page("p-1", "Nota", "pages/Nota.md")];
    const orphan = legacyEvent({ id: "huérfano", pagePath: "pages/Perdida.md", pageTitle: "Perdida" });
    const result = buildReviewLogMigration(pages, [orphan]);
    expect(result.updates).toEqual([]);
    expect(result.orphans).toEqual([orphan]);
  });
});
