// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { ReviewProgressStore, type ReviewStatsRepository } from "./review-progress";
import {
  parseReviewStats,
  serializeReviewStats,
  type ReviewStatsFile,
} from "../editor/review-stats";
import {
  parseReviewRing,
  serializeReviewRing,
  type ReviewRingEvent,
  type ReviewRingFile,
} from "../editor/review-ring";

function emptyStats(): ReviewStatsFile {
  return { version: 1, days: [] };
}

function emptyRing(): ReviewRingFile {
  return { version: 1, events: [] };
}

function makeRepo(overrides: Partial<ReviewStatsRepository> = {}): ReviewStatsRepository {
  return {
    loadStats: vi.fn(async () => emptyStats()),
    saveStats: vi.fn(async (s: ReviewStatsFile) => s),
    loadRing: vi.fn(async () => emptyRing()),
    saveRing: vi.fn(async (r: ReviewRingFile) => r),
    clearScope: vi.fn(async () => undefined),
    clearStats: vi.fn(async () => undefined),
    purgeCards: vi.fn(async () => emptyRing()),
    ...overrides,
  } as unknown as ReviewStatsRepository;
}

function makeEvent(overrides: Partial<ReviewRingEvent> = {}): ReviewRingEvent {
  return {
    id: "e1",
    updatedAt: "2026-12-03T09:00:00.000Z",
    at: "2026-12-03T09:00:00.000Z",
    date: "2026-12-03",
    deviceId: "dev-a",
    pageId: "p-1",
    blockId: "b-1",
    cardId: "fc-basic-p-1-b-1",
    rating: 3,
    before: {},
    after: { stability: 1, reps: 1 },
    state: "applied",
    ...overrides,
  };
}

/**
 * Repositorio en memoria que guarda el texto plano serializado, igual que los
 * archivos reales. Así un segundo store ejercita parseo y recarga de verdad.
 */
function persistentRepo(): ReviewStatsRepository {
  let statsText: string | null = null;
  let ringText: string | null = null;

  const readStats = (): ReviewStatsFile => {
    const parsed = parseReviewStats(statsText);
    if (!parsed.ok) throw new Error(parsed.error.message);
    return parsed.stats;
  };
  const readRing = (): ReviewRingFile => {
    const parsed = parseReviewRing(ringText);
    if (!parsed.ok) throw new Error(parsed.error.message);
    return parsed.ring;
  };

  return makeRepo({
    loadStats: vi.fn(async () => readStats()),
    saveStats: vi.fn(async (stats: ReviewStatsFile) => {
      statsText = serializeReviewStats(stats);
      return readStats();
    }),
    loadRing: vi.fn(async () => readRing()),
    saveRing: vi.fn(async (ring: ReviewRingFile) => {
      ringText = serializeReviewRing(ring);
      return readRing();
    }),
    clearScope: vi.fn(async () => {
      statsText = null;
      ringText = null;
    }),
    clearStats: vi.fn(async () => {
      statsText = null;
    }),
    purgeCards: vi.fn(async (cardIds: readonly string[]) => {
      ringText = serializeReviewRing({
        version: 1,
        events: readRing().events.filter((event) => !cardIds.includes(event.cardId)),
      });
      return readRing();
    }),
  });
}

describe("ReviewProgressStore F4", () => {
  it("record valida, applied++, hora local, ring applied; sin cardId en stats", async () => {
    let savedStats = emptyStats();
    let savedRing = emptyRing();
    const repo = makeRepo({
      saveStats: vi.fn(async (s: ReviewStatsFile) => { savedStats = s; return s; }),
      saveRing: vi.fn(async (r: ReviewRingFile) => { savedRing = r; return r; }),
      loadStats: vi.fn(async () => savedStats),
      loadRing: vi.fn(async () => savedRing),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.record({
      pageId: "p-1",
      blockId: "b-1",
      cardId: "fc-basic-p-1-b-1",
      rating: 3,
      before: {},
      after: { stability: 1 },
      at: "2026-12-03T09:15:00.000Z",
    });

    expect(savedStats.days).toHaveLength(1);
    expect(savedStats.days[0].applied).toBe(1);
    expect(savedStats.days[0].undone).toBe(0);
    expect(savedStats.days[0].hours.some((h) => h.applied === 1)).toBe(true);
    expect(JSON.stringify(savedStats)).not.toContain("cardId");
    expect(savedRing.events).toHaveLength(1);
    expect(savedRing.events[0].state).toBe("applied");
    expect(store.canUndo("dev-a")).toBe(true);
    expect(store.getStatsCounters()[0].applied).toBe(1);
  });

  it("101 repasos → 10 en ring", async () => {
    let savedRing = emptyRing();
    const repo = makeRepo({
      saveRing: vi.fn(async (r: ReviewRingFile) => { savedRing = r; return r; }),
      loadRing: vi.fn(async () => savedRing),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    for (let i = 0; i < 101; i += 1) {
      await store.record({
        pageId: "p-1",
        blockId: `b-${i}`,
        cardId: `fc-basic-p-1-b-${i}`,
        rating: 3,
        before: {},
        after: {},
        at: `2026-12-03T09:${String(i % 60).padStart(2, "0")}:00.000Z`,
      });
    }
    expect(savedRing.events).toHaveLength(10);
    expect(store.getRing()).toHaveLength(10);
  });

  it("undo/redo stats netas", async () => {
    let stats = emptyStats();
    let ring = emptyRing();
    const repo = makeRepo({
      loadStats: vi.fn(async () => stats),
      saveStats: vi.fn(async (s: ReviewStatsFile) => { stats = s; return s; }),
      loadRing: vi.fn(async () => ring),
      saveRing: vi.fn(async (r: ReviewRingFile) => { ring = r; return r; }),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.record({
      pageId: "p-1",
      blockId: "b-1",
      cardId: "fc-basic-p-1-b-1",
      rating: 3,
      before: {},
      after: { stability: 1 },
      at: "2026-12-03T09:00:00.000Z",
    });

    const appliedTotal = (): number => stats.days.reduce((sum, day) => sum + day.applied, 0);
    const undoneTotal = (): number => stats.days.reduce((sum, day) => sum + day.undone, 0);

    const undoEvent = store.takeUndo("dev-a");
    expect(undoEvent).not.toBeNull();
    await store.commitUndo(undoEvent!);
    expect(appliedTotal()).toBe(1);
    expect(undoneTotal()).toBe(1);
    expect(store.canRedo("dev-a")).toBe(true);

    const redoEvent = store.takeRedo("dev-a");
    expect(redoEvent).not.toBeNull();
    await store.commitRedo(redoEvent!);
    expect(appliedTotal()).toBe(2);
    expect(undoneTotal()).toBe(1);
    expect(store.canUndo("dev-a")).toBe(true);
  });

  it("undone-target=a: undone de mes pasado se cuenta en el mes actual", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 15, 10, 0, 0));
    try {
      let stats = emptyStats();
      const ring: ReviewRingFile = {
        version: 1,
        events: [makeEvent({ date: "2025-12-20", at: "2025-12-20T09:00:00.000Z" })],
      };
      const repo = makeRepo({
        loadStats: vi.fn(async () => stats),
        saveStats: vi.fn(async (s: ReviewStatsFile) => { stats = s; return s; }),
        loadRing: vi.fn(async () => ring),
      });
      const store = new ReviewProgressStore(null, repo, "dev-a");
      await store.load(true);
      const event = store.takeUndo("dev-a");
      expect(event?.date).toBe("2025-12-20");
      await store.commitUndo(event!);
      expect(stats.days.map((day) => day.date)).toEqual(["2026-01-15"]);
      expect(stats.days[0].undone).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("dos dispositivos no se deshacen cruzados", async () => {
    const ring: ReviewRingFile = {
      version: 1,
      events: [
        makeEvent({ id: "a", deviceId: "dev-a", at: "2026-12-03T09:00:00.000Z" }),
        makeEvent({ id: "b", deviceId: "dev-b", at: "2026-12-03T10:00:00.000Z" }),
      ],
    };
    const repo = makeRepo({ loadRing: vi.fn(async () => ring) });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.load(true);
    expect(store.takeUndo("dev-b")?.id).toBe("b");
    expect(store.takeUndo("dev-a")?.id).toBe("a");
  });

  it("recarga real: un segundo store lee stats y ring persistidos", async () => {
    const repo = persistentRepo();
    const first = new ReviewProgressStore(null, repo, "dev-a");
    await first.record({
      pageId: "p-1",
      blockId: "b-1",
      cardId: "fc-basic-p-1-b-1",
      rating: 3,
      before: {},
      after: { stability: 1 },
      at: "2026-12-03T10:00:00.000Z",
    });
    const persistedId = first.getRing()[0].id;

    const second = new ReviewProgressStore(null, repo, "dev-a");
    await second.load(true);

    expect(second.getStatsCounters()[0].applied).toBe(1);
    expect(second.getRing().map((event) => event.id)).toEqual([persistedId]);
    expect(second.canUndo("dev-a")).toBe(true);
    expect(second.canRedo("dev-a")).toBe(false);
  });

  it("reinicio conserva las pilas de deshacer y rehacer del dispositivo", async () => {
    const repo = persistentRepo();
    const first = new ReviewProgressStore(null, repo, "dev-a");
    await first.record({
      pageId: "p-1",
      blockId: "b-old",
      cardId: "fc-basic-p-1-b-old",
      rating: 3,
      before: {},
      after: {},
      at: "2026-12-03T09:00:00.000Z",
    });
    await first.record({
      pageId: "p-1",
      blockId: "b-new",
      cardId: "fc-basic-p-1-b-new",
      rating: 4,
      before: {},
      after: {},
      at: "2026-12-03T10:00:00.000Z",
    });
    const older = first.getRing().find((event) => event.at.startsWith("2026-12-03T09"))!;
    const newer = first.getRing().find((event) => event.at.startsWith("2026-12-03T10"))!;
    const undone = first.takeUndo("dev-a");
    expect(undone?.id).toBe(newer.id);
    await first.commitUndo(undone!);

    // Simula reinicio: un store nuevo reconstruye las pilas desde el ring.
    const restarted = new ReviewProgressStore(null, repo, "dev-a");
    await restarted.load(true);
    expect(restarted.canUndo("dev-a")).toBe(true);
    expect(restarted.canRedo("dev-a")).toBe(true);
    expect(restarted.takeUndo("dev-a")?.id).toBe(older.id);

    const redo = restarted.takeRedo("dev-a");
    expect(redo?.id).toBe(newer.id);
    await restarted.commitRedo(redo!);
    const counters = restarted.getStatsCounters();
    expect(counters.reduce((sum, day) => sum + day.applied, 0)).toBe(3);
    expect(counters.reduce((sum, day) => sum + day.undone, 0)).toBe(1);
  });

  it("clearScope delega, borra y recarga desde el repositorio sin backup", async () => {
    const repo = persistentRepo();
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.record({
      pageId: "p-1",
      blockId: "b-1",
      cardId: "fc-basic-p-1-b-1",
      rating: 3,
      before: {},
      after: {},
      at: "2026-12-03T09:00:00.000Z",
    });
    expect(store.getStatsCounters()).toHaveLength(1);

    await store.clearScope("all", 2026);
    expect(repo.clearScope).toHaveBeenCalledWith("all", 2026);
    expect(store.getStatsCounters()).toEqual([]);
    expect(store.getRing()).toHaveLength(0);
    expect(store.canUndo("dev-a")).toBe(false);
  });

  // F6.6: borrar todo deja solo cabecera; recargar no resucita datos.
  it("clearScope all vacía stats+ring y una recarga no resucita datos", async () => {
    const repo = persistentRepo();
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.record({
      pageId: "p-1",
      blockId: "b-1",
      cardId: "fc-basic-p-1-b-1",
      rating: 3,
      before: {},
      after: {},
      at: "2026-12-03T09:00:00.000Z",
    });
    expect(store.getStatsCounters()).toHaveLength(1);
    expect(store.getRing()).toHaveLength(1);

    await store.clearScope("all", 2026);
    expect(store.getStatsCounters()).toEqual([]);
    expect(store.getRing()).toHaveLength(0);

    // Recarga real desde el texto serializado persistido.
    const restarted = new ReviewProgressStore(null, repo, "dev-a");
    await restarted.load(true);
    expect(restarted.getStatsCounters()).toEqual([]);
    expect(restarted.getRing()).toHaveLength(0);
    expect(restarted.canUndo("dev-a")).toBe(false);
  });

  // F6.3: `#btn-clear-flashcard-stats` borra solo stats; no ring, no FSRS, no Pomodoro.
  it("clearStats borra solo estadísticas de repaso, no toca ring", async () => {
    const ring: ReviewRingFile = { version: 1, events: [makeEvent({ cardId: "fc-basic-p-1-b-1" })] };
    const repo = makeRepo({
      loadRing: vi.fn(async () => ring),
      clearStats: vi.fn(async () => undefined),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.load(true);
    expect(store.getRing()).toHaveLength(1);

    await store.clearStats("all", 2026);
    expect(repo.clearStats).toHaveBeenCalledWith("all", 2026);
    expect(store.getStatsCounters()).toEqual([]);
    // No se llama purgeCards ni se reescribe el ring.
    expect(repo.purgeCards).not.toHaveBeenCalled();
    expect(store.getRing()).toHaveLength(1);
  });

  it("purgeCards solo quita ring, no toca stats", async () => {
    const stats = { version: 1, days: [{ date: "2026-12-03", deviceId: "dev-a", applied: 1, undone: 0, hours: Array.from({ length: 24 }, () => ({ applied: 0, undone: 0 })) }] } as ReviewStatsFile;
    const ring: ReviewRingFile = { version: 1, events: [makeEvent({ cardId: "fc-basic-p-1-b-1" })] };
    const repo = makeRepo({
      loadStats: vi.fn(async () => stats),
      loadRing: vi.fn(async () => ring),
      purgeCards: vi.fn(async () => emptyRing()),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.load(true);
    await store.purgeCards(["fc-basic-p-1-b-1"]);
    expect(repo.purgeCards).toHaveBeenCalledWith(["fc-basic-p-1-b-1"]);
    expect(store.getStatsCounters()[0].applied).toBe(1);
    expect(store.getRing()).toHaveLength(0);
  });

  it("archivo corrupto no se pisa", async () => {
    const repo = makeRepo({ loadStats: vi.fn(async () => { throw new Error("corrupto"); }) });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await expect(store.record({
      pageId: "p-1", blockId: "b-1", cardId: "fc-basic-p-1-b-1", rating: 3, before: {}, after: {},
    })).rejects.toThrow("corrupto");
    expect(repo.saveStats).not.toHaveBeenCalled();
  });

  it("si falla escritura no se deja memoria adelantada", async () => {
    const repo = makeRepo({
      saveStats: vi.fn(async (s: ReviewStatsFile) => s),
      saveRing: vi.fn(async () => { throw new Error("no se pudo escribir"); }),
      loadStats: vi.fn(async () => emptyStats()),
      loadRing: vi.fn(async () => emptyRing()),
    });
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await expect(store.record({
      pageId: "p-1", blockId: "b-1", cardId: "fc-basic-p-1-b-1", rating: 3, before: {}, after: {},
    })).rejects.toThrow("no se pudo escribir");
    expect(store.getRing()).toHaveLength(0);
    expect(store.canUndo("dev-a")).toBe(false);
  });
});
