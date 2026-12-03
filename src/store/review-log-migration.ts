/**
 * Migración única del diario JSON legacy al bloque de eventos dentro de cada
 * nota Markdown. No modifica archivos: devuelve las notas a guardar y los
 * eventos huérfanos para que el llamador los rescate.
 */
import { normalizeDeckTitle } from "../deck-title";
import {
  normalizeReviewLogEvents,
  parseReviewLog,
  setReviewLogEvents,
  type ReviewLogEvent,
} from "../editor/review-log";
import type { BlockNode, PageData } from "../types";
import type { ReviewProgressEvent } from "./review-progress";

export interface ReviewLogPageUpdate {
  pageId: string;
  blockId: string;
  content: string;
}

export interface ReviewLogMigrationResult {
  updates: ReviewLogPageUpdate[];
  /** Eventos convertidos y asignados a una nota, ya deduplicados. */
  migrated: ReviewLogEvent[];
  /** Eventos sin nota destino; el llamador debe conservarlos. */
  orphans: ReviewProgressEvent[];
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.md$/i, "").toLowerCase();
}

function findPageForEvent(pages: readonly PageData[], event: ReviewProgressEvent): PageData | undefined {
  const normalizedPath = normalizePath(event.pagePath);
  const byPath = normalizedPath
    ? pages.find((page) => normalizePath(page.path) === normalizedPath)
    : undefined;
  if (byPath) return byPath;

  const exactTitle = pages.find(
    (page) => page.title.toLowerCase() === event.pageTitle.toLowerCase()
  );
  if (exactTitle) return exactTitle;

  const normalizedTitle = normalizeDeckTitle(event.pageTitle).toLowerCase();
  return pages.find((page) => normalizeDeckTitle(page.title).toLowerCase() === normalizedTitle);
}

export function convertLegacyReviewEvent(event: ReviewProgressEvent): ReviewLogEvent {
  return {
    id: event.id,
    at: event.at,
    date: event.date,
    deviceId: event.deviceId,
    updatedAt: event.updatedAt,
    state: event.state,
    cardId: event.cardId,
    blockId: event.blockId,
    ...(event.cardFingerprint ? { cardFingerprint: event.cardFingerprint } : {}),
    rating: event.rating,
    before: { ...event.before },
    after: { ...event.after },
  };
}

function pageBlock(page: PageData): BlockNode | undefined {
  return page.blocks[0];
}

/** Construye la migración sin tocar `pages`: cada update contiene el nuevo raw. */
export function buildReviewLogMigration(
  pages: readonly PageData[],
  legacyEvents: readonly ReviewProgressEvent[]
): ReviewLogMigrationResult {
  const grouped = new Map<PageData, ReviewLogEvent[]>();
  const orphans: ReviewProgressEvent[] = [];

  for (const event of legacyEvents) {
    const page = findPageForEvent(pages, event);
    if (!page) {
      orphans.push(event);
      continue;
    }
    const list = grouped.get(page) ?? [];
    list.push(convertLegacyReviewEvent(event));
    grouped.set(page, list);
  }

  const updates: ReviewLogPageUpdate[] = [];
  const migrated: ReviewLogEvent[] = [];
  for (const [page, converted] of grouped) {
    const block = pageBlock(page);
    if (!block) continue;
    const existing = parseReviewLog(block.content).events;
    const merged = normalizeReviewLogEvents([...existing, ...converted]);
    migrated.push(...merged);
    const content = setReviewLogEvents(block.content, merged);
    if (content !== block.content) {
      updates.push({ pageId: page.id, blockId: block.id, content });
    }
  }

  return { updates, migrated, orphans };
}
