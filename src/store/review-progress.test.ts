// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { ReviewProgressStore, type ReviewStatsRepository } from "./review-progress";
import type { ReviewStatsFile } from "../editor/review-stats";
import type { ReviewRingEvent, ReviewRingFile } from "../editor/review-ring";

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

  it("101 repasos → 100 en ring", async () => {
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
    expect(savedRing.events).toHaveLength(100);
    expect(store.getRing()).toHaveLength(100);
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

    const undoEvent = store.takeUndo("dev-a");
    expect(undoEvent).not.toBeNull();
    await store.commitUndo(undoEvent!);
    expect(stats.days[0].applied).toBe(1);
    expect(stats.days[0].undone).toBe(1);
    expect(store.canRedo("dev-a")).toBe(true);

    const redoEvent = store.takeRedo("dev-a");
    expect(redoEvent).not.toBeNull();
    await store.commitRedo(redoEvent!);
    expect(stats.days[0].applied).toBe(2);
    expect(stats.days[0].undone).toBe(1);
    expect(store.canUndo("dev-a")).toBe(true);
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

  it("clearScope delega sin backup y recarga", async () => {
    const repo = makeRepo();
    const store = new ReviewProgressStore(null, repo, "dev-a");
    await store.load(true);
    await store.clearScope("all", 2026);
    expect(repo.clearScope).toHaveBeenCalledWith("all", 2026);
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
