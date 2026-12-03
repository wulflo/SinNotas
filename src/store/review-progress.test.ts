// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  mergeReviewProgress,
  parseReviewProgress,
  persistReviewSnapshotTransition,
  ReviewProgressStore,
  ReviewStatsRepository,
  type ReviewProgressEvent,
  type ReviewProgressFile,
} from "./review-progress";
import { incrementReviewStats } from "../editor/review-stats";
import {
  normalizeReviewLogEvents,
  parseReviewLog,
  REVIEW_LOG_MARKER,
} from "../editor/review-log";
import type { BlockNode, PageData } from "../types";

function isoDaysAgo(days: number, extraMinutes = 0): string {
  return new Date(Date.now() - days * 86_400_000 + extraMinutes * 60_000).toISOString();
}

function isoDateDaysAgo(days: number): string {
  return isoDaysAgo(days).slice(0, 10);
}

function makeEvent(overrides: Partial<ReviewProgressEvent> = {}): ReviewProgressEvent {
  return {
    id: "event-1",
    at: isoDaysAgo(1),
    date: isoDateDaysAgo(1),
    deviceId: "device-a",
    updatedAt: isoDaysAgo(1),
    state: "applied",
    pagePath: "pages/Nota.md",
    pageTitle: "Nota",
    blockId: "b-1",
    cardId: "fc-basic-p1-b-1",
    cardType: "basic",
    rating: 3,
    before: {},
    after: {
      stability: 3.17,
      difficulty: 5.28,
      reps: 1,
      lastReviewDate: isoDaysAgo(1),
      intervalDays: 1,
      easeFactor: 2.5,
      dueDate: isoDaysAgo(0),
    },
    ...overrides,
  };
}

describe("diario de repasos compartido", () => {
  it("valida entradas y descarta rutas peligrosas o campos corruptos", () => {
    const parsed = parseReviewProgress(
      JSON.stringify({
        version: 1,
        entries: [
          makeEvent(),
          makeEvent({ id: "event-2", pagePath: "pages/../../etc/passwd" }),
          makeEvent({ id: "event-3", rating: 9 as never }),
          makeEvent({ id: "event-4", cardType: "unknown" as never }),
        ],
      })
    );
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].id).toBe("event-1");
  });

  it("trata un JSON corrupto como diario vacío", () => {
    expect(parseReviewProgress("{no es json").entries).toEqual([]);
    expect(parseReviewProgress(null).entries).toEqual([]);
  });

  it("conserva el estado FSRS válido y descarta valores fuera de rango", () => {
    const parsed = parseReviewProgress(
      JSON.stringify({
        version: 1,
        entries: [
          makeEvent({
            id: "learning",
            after: {
              stability: 3.71,
              difficulty: 5.16,
              reps: 1,
              lapses: 0,
              lastReviewDate: "2026-10-24T10:00:00.000Z",
              intervalDays: 10 / 1440,
              state: 1,
              learningStep: 1,
            },
          }),
          makeEvent({
            id: "invalid-state",
            after: { reps: 2, state: 9 as never },
          }),
        ],
      })
    );

    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0].after).toMatchObject({ state: 1, learningStep: 1 });
    expect(parsed.entries[1].after.state).toBeUndefined();
  });

  it("descarta estabilidades no positivas y dificultades fuera de rango, pero conserva el rastro rápido", () => {
    const parsed = parseReviewProgress(
      JSON.stringify({
        version: 1,
        entries: [
          makeEvent({
            after: {
              stability: 0,
              stabilityFast: -1,
              difficulty: 99,
              reps: 2,
              lapses: 0,
            },
          }),
        ],
      })
    );

    expect(parsed.entries[0].after.stability).toBeUndefined();
    // FSRS-7 puede producir un rastro rápido negativo; conservarlo evita un
    // falso conflicto al comparar la instantánea con la nota.
    expect(parsed.entries[0].after.stabilityFast).toBe(-1);
    expect(parsed.entries[0].after.difficulty).toBeUndefined();
    expect(parsed.entries[0].after.reps).toBe(2);
  });

  it("une historiales de dos equipos sin duplicar repasos", () => {
    const left: ReviewProgressFile = {
      version: 1,
      entries: [makeEvent({ id: "a", at: isoDaysAgo(1, 0) })],
    };
    const right: ReviewProgressFile = {
      version: 1,
      entries: [
        makeEvent({ id: "b", at: isoDaysAgo(1, 60) }),
        makeEvent({ id: "a", at: isoDaysAgo(1, 0) }),
      ],
    };
    const merged = mergeReviewProgress(left, right);
    expect(merged.entries.map((entry) => entry.id)).toEqual(["a", "b"]);
  });

  it("para el mismo repaso gana la actualización de estado más reciente", () => {
    const applied = makeEvent({
      id: "same",
      state: "applied",
      updatedAt: isoDaysAgo(1),
    });
    const undone = makeEvent({
      id: "same",
      state: "undone",
      updatedAt: isoDaysAgo(0),
    });
    const merged = mergeReviewProgress(
      { version: 1, entries: [applied] },
      { version: 1, entries: [undone] }
    );
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0].state).toBe("undone");
  });

  it("admite 50.000 repasos en el diario agregado", () => {
    const entries = Array.from({ length: 50_000 }, (_unused, index) =>
      makeEvent({
        id: `bulk-${index}`,
        at: isoDaysAgo(0),
        date: isoDateDaysAgo(0),
        updatedAt: isoDaysAgo(0),
      })
    );
    const parsed = parseReviewProgress(JSON.stringify({ version: 1, entries }));
    expect(parsed.entries).toHaveLength(50_000);
    expect(parsed.entries[49_999].id).toBe("bulk-49999");
  });

  it("descarta los repasos de más de un año para acotar el diario", () => {
    const parsed = parseReviewProgress(
      JSON.stringify({
        version: 1,
        entries: [
          makeEvent({ id: "recent", at: isoDaysAgo(10), date: isoDateDaysAgo(10) }),
          makeEvent({ id: "old", at: isoDaysAgo(400), date: isoDateDaysAgo(400) }),
        ],
      })
    );
    expect(parsed.entries.map((entry) => entry.id)).toEqual(["recent"]);
  });
});

describe("ReviewProgressStore - deshacer tras una recarga", () => {
  const storage = new Map<string, string>();
  const fakeLocalStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value);
    },
    removeItem: (key: string) => {
      storage.delete(key);
    },
    clear: () => storage.clear(),
    key: (index: number) => [...storage.keys()][index] ?? null,
    get length() {
      return storage.size;
    },
  };

  beforeEach(() => {
    storage.clear();
    Object.defineProperty(globalThis, "localStorage", {
      value: fakeLocalStorage,
      configurable: true,
    });
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  it("guarda la instantánea sin descartar valores finitos al registrar un repaso", async () => {
    const store = new ReviewProgressStore();
    const after = {
      stability: 11.7841,
      difficulty: 5.26,
      stabilityFast: -0.5, // FSRS-7 puede producirlo; no debe descartarse
      reps: 1,
      lapses: 0,
      intervalDays: 54,
      easeFactor: 2.5,
      lastReviewDate: "2026-11-25T02:02:32.369Z",
      dueDate: "2027-01-17T03:00:00.000Z",
      state: 2 as const,
    };
    const event = await store.record({
      pagePath: "pages/Nota.md",
      pageTitle: "Nota",
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 4,
      before: {},
      after,
    });
    expect(event.after).toEqual(after);
    expect(parseReviewProgress(fakeLocalStorage.getItem("sinnotas-review-progress-v1")).entries[0].after).toEqual(after);
  });

  it("deshace en orden de repaso aunque los guardados terminen desordenados", async () => {
    const store = new ReviewProgressStore();
    // `at` explícito simula dos calificaciones rápidas cuyo guardado termina
    // al revés: record() las apila en orden de finalización.
    await store.record({
      pagePath: "pages/Nota.md", pageTitle: "Nota", blockId: "b-1",
      cardId: "fc-1", cardType: "basic", rating: 3,
      at: "2026-11-24T10:00:00.000Z", before: {}, after: { reps: 1 },
    });
    await store.record({
      pagePath: "pages/Nota.md", pageTitle: "Nota", blockId: "b-2",
      cardId: "fc-2", cardType: "basic", rating: 3,
      at: "2026-11-24T10:00:05.000Z", before: {}, after: { reps: 1 },
    });
    expect(store.takeUndo()?.cardId).toBe("fc-2");
    expect(store.takeUndo()?.cardId).toBe("fc-1");
  });

  it("borra todo el diario sin que la fusión lo revive", async () => {
    const store = new ReviewProgressStore();
    await store.record({
      pagePath: "pages/Nota.md", pageTitle: "Nota", blockId: "b-1",
      cardId: "fc-1", cardType: "basic", rating: 3, before: {}, after: { reps: 1 },
    });
    expect(store.canUndo()).toBe(true);
    await store.clear();
    expect(store.canUndo()).toBe(false);
    expect(store.getEntries()).toEqual([]);
    expect(parseReviewProgress(fakeLocalStorage.getItem("sinnotas-review-progress-v1")).entries).toEqual([]);
  });

  it("actualiza el evento del archivo aunque el objeto en memoria se haya clonado", async () => {
    const store = new ReviewProgressStore();
    await store.record({
      pagePath: "pages/Nota.md",
      pageTitle: "Nota",
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1, intervalDays: 1 },
    });

    // Simula lo que ocurre al leer la respuesta de Rust: los eventos se
    // reconstruyen como objetos nuevos y las pilas conservan los antiguos.
    const cloned = parseReviewProgress(
      JSON.stringify((store as unknown as { file: ReviewProgressFile }).file)
    );
    (store as unknown as { file: ReviewProgressFile }).file = cloned;

    const undo = store.takeUndo();
    expect(undo).not.toBeNull();
    await store.commitUndo(undo!);
    expect(parseReviewProgress(fakeLocalStorage.getItem("sinnotas-review-progress-v1")).entries[0].state).toBe(
      "undone"
    );
    expect(store.canRedo()).toBe(true);

    const redo = store.takeRedo();
    expect(redo?.id).toBe(undo?.id);
    await store.commitRedo(redo!);
    expect(parseReviewProgress(fakeLocalStorage.getItem("sinnotas-review-progress-v1")).entries[0].state).toBe(
      "applied"
    );
  });

  it("el delta guarda también el cambio de estado al deshacer", async () => {
    const store = new ReviewProgressStore();
    const event = await store.record({
      pagePath: "pages/Nota.md",
      pageTitle: "Nota",
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1, intervalDays: 1 },
    });
    const undone = store.takeUndo();
    expect(undone?.id).toBe(event.id);
    await store.commitUndo(undone!);

    const saved = parseReviewProgress(fakeLocalStorage.getItem("sinnotas-review-progress-v1"));
    expect(saved.entries.find((entry) => entry.id === event.id)?.state).toBe("undone");
  });

  it("la demo web acota el diario a 4 MB", () => {
    const entries = Array.from({ length: 6_000 }, (_unused, index) =>
      makeEvent({ id: `web-${index}`, pageTitle: "N".repeat(400) })
    );
    const merged = mergeReviewProgress(
      { version: 1, entries: [] },
      { version: 1, entries },
      4_000_000
    );
    expect(JSON.stringify(merged).length).toBeLessThan(4_000_000);
  });

  it("la pila de deshacer se acota a 100 también durante la sesión", async () => {
    const store = new ReviewProgressStore();
    for (let index = 0; index < 105; index += 1) {
      await store.record({
        pagePath: "pages/Nota.md",
        pageTitle: "Nota",
        blockId: `b-${index}`,
        cardId: `fc-basic-p1-b-${index}`,
        cardType: "basic",
        rating: 3,
        before: {},
        after: { reps: 1, intervalDays: 1 },
      });
    }

    let undone = 0;
    while (store.takeUndo()) undone += 1;
    expect(undone).toBe(100);
  });

  it("revierte pila y estado si falla la escritura al deshacer", async () => {
    const store = new ReviewProgressStore();
    const event = await store.record({
      pagePath: "pages/Nota.md",
      pageTitle: "Nota",
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1, intervalDays: 1 },
    });

    const taken = store.takeUndo();
    expect(taken?.id).toBe(event.id);
    const originalSetItem = fakeLocalStorage.setItem;
    fakeLocalStorage.setItem = () => {
      throw new Error("disco lleno");
    };
    try {
      await expect(store.commitUndo(taken!)).rejects.toThrow("disco lleno");
    } finally {
      fakeLocalStorage.setItem = originalSetItem;
    }

    expect(store.getEntries().find((entry) => entry.id === event.id)?.state).toBe("applied");
    expect(store.canUndo()).toBe(true);
    expect(store.canRedo()).toBe(false);
  });

  it("restaura la pila de rehacer si falla su persistencia", async () => {
    const store = new ReviewProgressStore();
    const event = await store.record({
      pagePath: "pages/Nota.md",
      pageTitle: "Nota",
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1, intervalDays: 1 },
    });
    const undo = store.takeUndo()!;
    await store.commitUndo(undo);
    const redo = store.takeRedo()!;
    const originalSetItem = fakeLocalStorage.setItem;
    fakeLocalStorage.setItem = () => {
      throw new Error("disco lleno");
    };
    try {
      await expect(store.commitRedo(redo)).rejects.toThrow("disco lleno");
    } finally {
      fakeLocalStorage.setItem = originalSetItem;
    }

    expect(store.getEntries().find((entry) => entry.id === event.id)?.state).toBe("undone");
    expect(store.canUndo()).toBe(false);
    expect(store.canRedo()).toBe(true);
  });

  it("compensa el snapshot Markdown si no se puede persistir la transición del diario", async () => {
    const calls: string[] = [];
    const failure = new Error("diario no disponible");

    await expect(
      persistReviewSnapshotTransition(
        async () => {
          calls.push("apply");
          return true;
        },
        async () => {
          calls.push("persist");
          throw failure;
        },
        async () => {
          calls.push("rollback");
          return true;
        }
      )
    ).rejects.toBe(failure);
    expect(calls).toEqual(["apply", "persist", "rollback"]);
  });
});

describe("ReviewProgressStore con historial en Markdown", () => {
  const markdownStorage = new Map<string, string>();
  const markdownLocalStorage = {
    getItem: (key: string) => markdownStorage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      markdownStorage.set(key, value);
    },
    removeItem: (key: string) => {
      markdownStorage.delete(key);
    },
    clear: () => markdownStorage.clear(),
    key: (index: number) => [...markdownStorage.keys()][index] ?? null,
    get length() {
      return markdownStorage.size;
    },
  };

  beforeEach(() => {
    markdownStorage.clear();
    Object.defineProperty(globalThis, "localStorage", {
      value: markdownLocalStorage,
      configurable: true,
    });
    markdownLocalStorage.setItem("sinnotas-review-log-migrated-v1", "true");
  });

  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  function makePage(): PageData {
    const block: BlockNode = { id: "b-1", type: "text", content: "Pregunta #card", children: [] };
    return { id: "p-1", title: "Nota", path: "pages/Nota.md", blocks: [block] };
  }

  it("record escribe el evento en el bloque y no en el JSON legacy", async () => {
    const page = makePage();
    const saved: PageData[] = [];
    const store = new ReviewProgressStore({
      getPages: () => [page],
      savePage: async (target) => {
        saved.push(target);
      },
    });

    await store.record({
      pagePath: page.path,
      pageTitle: page.title,
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1 },
    });

    expect(page.blocks[0].content).toContain(REVIEW_LOG_MARKER);
    expect(parseReviewLog(page.blocks[0].content).events).toHaveLength(1);
    expect(saved).toHaveLength(1);
    expect(localStorage.getItem("sinnotas-review-progress-v1")).toBeNull();
  });

  it("commitUndo añade el estado deshecho al log sin borrar la línea anterior", async () => {
    const page = makePage();
    const store = new ReviewProgressStore({
      getPages: () => [page],
      savePage: async () => undefined,
    });
    await store.record({
      pagePath: page.path,
      pageTitle: page.title,
      blockId: "b-1",
      cardId: "fc-basic-p1-b-1",
      cardType: "basic",
      rating: 3,
      before: {},
      after: { reps: 1 },
    });

    const undo = store.takeUndo()!;
    await store.commitUndo(undo);

    const rawEvents = parseReviewLog(page.blocks[0].content).events;
    expect(rawEvents).toHaveLength(2);
    expect(normalizeReviewLogEvents(rawEvents)).toHaveLength(1);
    expect(normalizeReviewLogEvents(rawEvents)[0].state).toBe("undone");
  });

  it("ReviewStatsRepository usa el espejo web y respeta los ámbitos", async () => {
    localStorage.clear();
    const repository = new ReviewStatsRepository("/vault");
    const stats = incrementReviewStats(
      { version: 1, days: [] },
      { date: "2026-12-03", deviceId: "dev-a", hour: 8, kind: "applied" }
    );
    await repository.saveStats(stats);
    expect((await repository.loadStats()).days[0].hours[8].applied).toBe(1);
    expect((await repository.loadRing()).events).toEqual([]);

    await repository.clearScope("all", 2026);
    expect((await repository.loadStats()).days).toEqual([]);
  });
});
