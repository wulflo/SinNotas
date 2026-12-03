import { describe, expect, it } from "vitest";
import {
  isReviewLogEvent,
  normalizeReviewLogEvents,
  parseReviewLog,
  removeReviewLogBlock,
  REVIEW_LOG_CLOSE,
  REVIEW_LOG_FORBIDDEN_FIELDS,
  REVIEW_LOG_MARKER,
  REVIEW_LOG_OPEN,
  REVIEW_LOG_VERSION,
  setReviewLogEvents,
  type ReviewLogEvent,
} from "./review-log";

function validEvent(): ReviewLogEvent {
  return {
    id: "event-1",
    at: "2026-12-02T20:00:00.000Z",
    date: "2026-12-02",
    deviceId: "device-1",
    updatedAt: "2026-12-02T20:00:00.000Z",
    state: "applied",
    cardId: "fc-basic-p-welcome-b-1",
    blockId: "b-1",
    cardFingerprint: "abc123",
    rating: 3,
    before: { stability: 1 },
    after: { stability: 2 },
  };
}

describe("review log v1", () => {
  it("expone un marcador versionado", () => {
    expect(REVIEW_LOG_VERSION).toBe(1);
    expect(REVIEW_LOG_MARKER).toBe("SINNOTAS-REVIEW-LOG:v1");
    expect(REVIEW_LOG_OPEN).toBe("<!-- SINNOTAS-REVIEW-LOG:v1");
    expect(REVIEW_LOG_CLOSE).toBe("-->");
  });

  it("acepta un evento válido", () => {
    expect(isReviewLogEvent(validEvent())).toBe(true);
  });

  it("acepta evento sin huella ni estado deshecho", () => {
    const event = validEvent();
    delete event.cardFingerprint;
    event.state = "undone";
    expect(isReviewLogEvent(event)).toBe(true);
  });

  it("rechaza campos que hacen dependiente del archivo", () => {
    const event = validEvent() as unknown as Record<string, unknown>;
    event.pagePath = "pages/Welcome.md";
    expect(isReviewLogEvent(event)).toBe(false);
  });

  it("declara como prohibidos contenido y ruta", () => {
    expect(REVIEW_LOG_FORBIDDEN_FIELDS).toContain("pagePath");
    expect(REVIEW_LOG_FORBIDDEN_FIELDS).toContain("question");
    expect(REVIEW_LOG_FORBIDDEN_FIELDS).toContain("answer");
  });

  it("rechaza fecha, rating y estado inválidos", () => {
    const badDate = { ...validEvent(), date: "02-12-2026" };
    const badRating = { ...validEvent(), rating: 5 };
    const badState = { ...validEvent(), state: "pending" };
    expect(isReviewLogEvent(badDate)).toBe(false);
    expect(isReviewLogEvent(badRating)).toBe(false);
    expect(isReviewLogEvent(badState)).toBe(false);
  });

  it("rechaza snapshots que no son objetos", () => {
    expect(isReviewLogEvent({ ...validEvent(), before: null })).toBe(false);
    expect(isReviewLogEvent({ ...validEvent(), after: [] })).toBe(false);
  });
});

describe("review log parser y serializer", () => {
  it("parsea un bloque CRLF con BOM conservando eventos", () => {
    const event = validEvent();
    const content = [
      "\uFEFF---",
      "title:: X",
      "---",
      "Texto #card",
      "due-date:: 2026-12-02",
      REVIEW_LOG_OPEN,
      JSON.stringify(event),
      REVIEW_LOG_CLOSE,
      "",
    ].join("\r\n");

    const parsed = parseReviewLog(content);
    expect(parsed.malformed).toBe(false);
    expect(parsed.events).toEqual([event]);
    expect(parsed.invalidLines).toEqual([]);
    expect(parsed.block).toEqual({ start: 5, end: 7 });
  });

  it("ignora solo líneas JSON inválidas", () => {
    const event = validEvent();
    const content = [
      REVIEW_LOG_OPEN,
      "{no es json}",
      JSON.stringify(event),
      JSON.stringify({ id: "incompleto" }),
      REVIEW_LOG_CLOSE,
      "",
    ].join("\n");

    const parsed = parseReviewLog(content);
    expect(parsed.events).toEqual([event]);
    expect(parsed.invalidLines).toEqual([1, 3]);
  });

  it("marca como malformado un bloque sin cierre o duplicado", () => {
    const event = validEvent();
    const withoutClose = `${REVIEW_LOG_OPEN}\n${JSON.stringify(event)}\n`;
    const duplicated = `${REVIEW_LOG_OPEN}\n${JSON.stringify(event)}\n${REVIEW_LOG_OPEN}\n${REVIEW_LOG_CLOSE}\n`;
    expect(parseReviewLog(withoutClose).malformed).toBe(true);
    expect(parseReviewLog(duplicated).malformed).toBe(true);
  });

  it("no reescribe un bloque malformado", () => {
    const content = `${REVIEW_LOG_OPEN}\n${JSON.stringify(validEvent())}\n`;
    expect(setReviewLogEvents(content, [])).toBe(content);
  });

  it("dedupe por id/updatedAt y ordena por at/id", () => {
    const early = { ...validEvent(), id: "a", at: "2026-12-02T08:00:00.000Z", updatedAt: "2026-12-02T08:00:00.000Z" };
    const older = { ...validEvent(), id: "b", at: "2026-12-02T09:00:00.000Z", updatedAt: "2026-12-02T09:00:00.000Z" };
    const newer = { ...older, rating: 4 as const, updatedAt: "2026-12-02T09:01:00.000Z" };

    const normalized = normalizeReviewLogEvents([newer, older, early]);
    expect(normalized.map((event) => event.id)).toEqual(["a", "b"]);
    expect(normalized[1].rating).toBe(4);
  });

  it("reemplaza el bloque conservando BOM, CRLF y contenido exterior", () => {
    const oldEvent = { ...validEvent(), id: "old" };
    const nextEvent = { ...validEvent(), id: "next", rating: 4 as const };
    const before = [
      "\uFEFF---",
      "title:: X",
      "---",
      "Texto #card",
      "due-date:: 2026-12-02",
      REVIEW_LOG_OPEN,
      JSON.stringify(oldEvent),
      REVIEW_LOG_CLOSE,
      "Cola",
      "",
    ].join("\r\n");

    const after = setReviewLogEvents(before, [nextEvent]);
    expect(after.startsWith("\uFEFF")).toBe(true);
    expect(after).toContain("Texto #card");
    expect(after).toContain("due-date:: 2026-12-02");
    expect(after).toContain("Cola");
    expect(after).not.toContain(JSON.stringify(oldEvent));
    expect(after).toContain(JSON.stringify(nextEvent));
    expect(after.endsWith("\r\n")).toBe(true);
    expect(after.replace(/\r\n/g, "").includes("\n")).toBe(false);
  });

  it("añade el bloque sin destruir el contenido previo", () => {
    const content = "Texto #card\ndue-date:: 2026-12-02\n";
    const event = validEvent();
    expect(setReviewLogEvents(content, [event])).toBe(
      `Texto #card\ndue-date:: 2026-12-02\n${REVIEW_LOG_OPEN}\n${JSON.stringify(event)}\n${REVIEW_LOG_CLOSE}\n`
    );
  });

  it("elimina el bloque y deja una sola línea en blanco adyacente", () => {
    const content = [
      "Texto",
      "",
      REVIEW_LOG_OPEN,
      JSON.stringify(validEvent()),
      REVIEW_LOG_CLOSE,
      "",
      "Cola",
      "",
    ].join("\n");

    const removed = removeReviewLogBlock(content);
    expect(removed).not.toContain(REVIEW_LOG_MARKER);
    expect(removed).toBe("Texto\n\nCola\n");
  });
});
