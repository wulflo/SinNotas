// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  emptyReviewRing,
  serializeReviewRing,
  type ReviewRingEvent,
} from "../editor/review-ring";
import {
  loadReviewRingCache,
  migrateLegacyReviewRing,
  saveReviewRingCache,
  webReviewRingCacheKey,
} from "./review-ring-cache";
import { webReviewRingKey } from "./review-stats-web";

const ROOT = "/vault/demo";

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
    after: { stability: 1.2, reps: 2 },
    state: "applied",
    ...overrides,
  };
}

describe("caché local del ring de repasos", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("guarda y lee el ring JSON v2", async () => {
    await saveReviewRingCache(ROOT, { version: 2, events: [event()] });
    expect(localStorage.getItem(webReviewRingCacheKey(ROOT))).toContain('"version":2');
    const loaded = await loadReviewRingCache(ROOT);
    expect(loaded.events).toHaveLength(1);
    expect(loaded.events[0].id).toBe("r1");
  });

  it("ignora una caché corrupta sin lanzar ni reescribirla", async () => {
    localStorage.setItem(webReviewRingCacheKey(ROOT), "basura");
    expect(await loadReviewRingCache(ROOT)).toEqual(emptyReviewRing());
    expect(localStorage.getItem(webReviewRingCacheKey(ROOT))).toBe("basura");
  });

  it("migra el ring legacy una sola vez y no resucita historial borrado", async () => {
    localStorage.setItem(
      webReviewRingKey(ROOT),
      serializeReviewRing({ version: 2, events: [event()] })
    );
    expect(await migrateLegacyReviewRing(ROOT)).toBe(true);
    expect((await loadReviewRingCache(ROOT)).events).toHaveLength(1);

    // Con caché existente (aunque quede vacía) no se vuelve a importar.
    await saveReviewRingCache(ROOT, emptyReviewRing());
    expect(await migrateLegacyReviewRing(ROOT)).toBe(false);
    expect((await loadReviewRingCache(ROOT)).events).toHaveLength(0);
  });

  it("no pisa una caché existente ni importa un legacy corrupto", async () => {
    await saveReviewRingCache(ROOT, { version: 2, events: [event({ id: "cache" })] });
    localStorage.setItem(
      webReviewRingKey(ROOT),
      serializeReviewRing({ version: 2, events: [event({ id: "legacy" })] })
    );
    expect(await migrateLegacyReviewRing(ROOT)).toBe(false);
    expect((await loadReviewRingCache(ROOT)).events[0].id).toBe("cache");

    localStorage.clear();
    localStorage.setItem(webReviewRingKey(ROOT), "basura");
    expect(await migrateLegacyReviewRing(ROOT)).toBe(false);
    expect(await loadReviewRingCache(ROOT)).toEqual(emptyReviewRing());
  });
});
