import { describe, expect, it } from "vitest";
import {
  REVIEW_RING_JSON_VERSION,
  REVIEW_RING_HEADER,
  REVIEW_RING_LIMIT,
  appendReviewRing,
  filterReviewRingScope,
  mergeReviewRing,
  parseReviewRing,
  parseReviewRingJson,
  purgeReviewRingCards,
  serializeReviewRing,
  serializeReviewRingJson,
  type ReviewRingEvent,
  type ReviewRingFile,
} from "./review-ring";

function event(overrides: Partial<ReviewRingEvent> = {}): ReviewRingEvent {
  return {
    id: "r1",
    updatedAt: "2026-12-03T10:00:00.000Z",
    at: "2026-12-03T09:59:00.000Z",
    date: "2026-12-03",
    deviceId: "dev-a",
    pageId: "p-1",
    blockId: "b-1",
    cardId: "fc-basic-p-1-b-1",
    rating: 3,
    before: {},
    after: {
      stability: 1.2,
      difficulty: 5,
      dueDate: "2026-12-04T00:00:00.000Z",
      state: 2,
    },
    state: "applied",
    ...overrides,
  };
}

function ring(events: ReviewRingEvent[] = []): ReviewRingFile {
  return { version: 2, events };
}

function atOffset(minutes: number): string {
  return new Date(Date.UTC(2026, 11, 3, 10, 0, 0) + minutes * 60_000).toISOString();
}

describe("review-ring", () => {
  it("acepta un archivo vacío o solo con cabecera", () => {
    expect(parseReviewRing("")).toEqual({ ok: true, ring: ring() });
    expect(parseReviewRing(REVIEW_RING_HEADER)).toEqual({ ok: true, ring: ring() });
  });

  it("serializa y vuelve a parsear snapshots y estados", () => {
    const original = ring([
      event({
        id: "r2",
        state: "undone",
        updatedAt: "2026-12-03T11:00:00.000Z",
        cardFingerprint: "a|b;c",
        before: { stability: 0.8, reps: 1 },
        after: { stability: 1.2, reps: 2, learningStep: 1 },
      }),
    ]);
    const raw = serializeReviewRing(original);
    const parsed = parseReviewRing(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.ring.events).toHaveLength(1);
    expect(parsed.ring.events[0]).toMatchObject({
      id: "r2",
      state: "undone",
      cardFingerprint: "a|b;c",
      before: { stability: 0.8, reps: 1 },
      after: { stability: 1.2, reps: 2, learningStep: 1 },
    });
    expect(serializeReviewRing(parsed.ring)).toBe(raw);
  });

  it("conserva exactamente 10 eventos", () => {
    let current = ring();
    for (let index = 0; index < REVIEW_RING_LIMIT; index += 1) {
      current = appendReviewRing(
        current,
        event({
          id: `r-${index}`,
          updatedAt: atOffset(index),
          at: atOffset(index),
        })
      );
    }
    expect(current.events).toHaveLength(REVIEW_RING_LIMIT);
  });

  it("al añadir el 101 descarta el más antiguo", () => {
    let current = ring();
    for (let index = 0; index < REVIEW_RING_LIMIT + 1; index += 1) {
      current = appendReviewRing(
        current,
        event({
          id: `r-${index}`,
          updatedAt: atOffset(index),
          at: atOffset(index),
        })
      );
    }
    expect(current.events).toHaveLength(REVIEW_RING_LIMIT);
    expect(current.events.some((entry) => entry.id === "r-0")).toBe(false);
    expect(current.events.some((entry) => entry.id === `r-${REVIEW_RING_LIMIT}`)).toBe(true);
  });

  it("deduplica por id y gana el updatedAt mayor", () => {
    const older = event({ id: "same", updatedAt: "2026-12-03T10:00:00.000Z" });
    const newer = event({
      id: "same",
      updatedAt: "2026-12-03T10:05:00.000Z",
      state: "undone",
    });
    expect(mergeReviewRing(ring([older]), ring([newer])).events).toEqual([newer]);
    expect(mergeReviewRing(ring([newer]), ring([older])).events).toEqual([newer]);
  });

  it("resuelve un conflicto con el mismo updatedAt de forma determinista", () => {
    const applied = event({ id: "same", state: "applied" });
    const undone = event({ id: "same", state: "undone" });
    expect(mergeReviewRing(ring([applied]), ring([undone])).events[0].state).toBe("undone");
    expect(mergeReviewRing(ring([undone]), ring([applied])).events[0].state).toBe("undone");
  });

  it("rechaza una línea inválida sin reescribir", () => {
    const parsed = parseReviewRing(`${REVIEW_RING_HEADER}\nR3|solo-esto\n`);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error.code).toBe("invalid-line");
  });

  it("rechaza ids con caracteres de control y fechas inyectadas", () => {
    const valid = serializeReviewRing(ring([event()]));
    expect(parseReviewRing(valid.replace("|r1|", "|r1\u0000|")).ok).toBe(false);
    expect(
      parseReviewRing(valid.replace("due-date\\=2026-12-04T00:00:00.000Z", "due-date\\=javascript:alert(1)"))
        .ok
    ).toBe(false);
  });

  it("purga por cardId al reiniciar FSRS", () => {
    const current = ring([
      event({ id: "r1", cardId: "card-a" }),
      event({ id: "r2", cardId: "card-b" }),
    ]);
    expect(purgeReviewRingCards(current, ["card-a"]).events.map((entry) => entry.id)).toEqual([
      "r2",
    ]);
  });

  it("filtra por ámbito previous/current/all conservando lo que sobrevive", () => {
    const current = ring([
      event({ id: "r1", at: "2024-12-31T10:00:00.000Z" }),
      event({ id: "r2", at: "2025-06-01T10:00:00.000Z" }),
      event({ id: "r3", at: "2026-01-01T10:00:00.000Z" }),
    ]);
    expect(filterReviewRingScope(current, "all", 2026).events).toEqual([]);
    expect(
      filterReviewRingScope(current, "current", 2026).events.map((entry) => entry.id)
    ).toEqual(["r1", "r2"]);
    expect(
      filterReviewRingScope(current, "previous", 2026).events.map((entry) => entry.id)
    ).toEqual(["r3"]);
  });
});

describe("review-ring JSON v2 (caché local)", () => {
  it("serializa y vuelve a parsear con snapshots como objetos", () => {
    const original = ring([
      event({
        cardFingerprint: "a|b;c",
        before: { stability: 0.8, reps: 1 },
        after: {
          stability: 1.2,
          reps: 2,
          learningStep: 1,
          dueDate: "2026-12-04T00:00:00.000Z",
          state: 2,
        },
      }),
    ]);
    const raw = serializeReviewRingJson(original);
    expect(JSON.parse(raw).version).toBe(REVIEW_RING_JSON_VERSION);
    const parsed = parseReviewRingJson(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.ring.events[0]).toMatchObject({
      id: "r1",
      cardFingerprint: "a|b;c",
      before: { stability: 0.8, reps: 1 },
      after: { learningStep: 1, state: 2 },
    });
    expect(parsed.ring).toEqual(original);
  });

  it("acepta vacío y rechaza versión, JSON roto y eventos inválidos", () => {
    expect(parseReviewRingJson("")).toEqual({ ok: true, ring: ring() });
    expect(parseReviewRingJson(JSON.stringify({ version: 1, events: [] })).ok).toBe(false);
    expect(parseReviewRingJson("basura").ok).toBe(false);
    expect(
      parseReviewRingJson(JSON.stringify({ version: 2, events: [{ ...event(), extra: 1 }] })).ok
    ).toBe(false);
    expect(
      parseReviewRingJson(
        JSON.stringify({ version: 2, events: [{ ...event(), before: { stability: "x" } }] })
      ).ok
    ).toBe(false);
    expect(
      parseReviewRingJson(JSON.stringify({ version: 2, events: [{ ...event(), state: "otro" }] }))
        .ok
    ).toBe(false);
    expect(
      parseReviewRingJson(JSON.stringify({ version: 2, events: [{ ...event(), rating: 5 }] })).ok
    ).toBe(false);
  });

  it("acota a 10 eventos también en JSON", () => {
    const events = Array.from({ length: REVIEW_RING_LIMIT + 1 }, (_value, index) =>
      event({ id: `r-${index}`, updatedAt: atOffset(index), at: atOffset(index) })
    );
    expect(
      parseReviewRingJson(JSON.stringify({ version: 2, events })).ok
    ).toBe(false);
    const parsed = parseReviewRingJson(serializeReviewRingJson(ring(events)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.ring.events).toHaveLength(REVIEW_RING_LIMIT);
    expect(parsed.ring.events.some((entry) => entry.id === "r-0")).toBe(false);
  });
});
