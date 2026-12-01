/** Filtros rápidos de «Todas las páginas» (equivalente a los QuickFilters de DB Folder). */
import type { PageData } from "../types";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { pageCreatedMs, pageUpdatedMs } from "./all-pages";
import type { AllPagesQuickFilterId } from "./all-pages-view-config";

const DAY_MS = 86_400_000;

export interface AllPagesQuickFilter {
  id: AllPagesQuickFilterId;
  label: string;
  tone: string;
}

export const ALL_PAGES_QUICK_FILTERS: readonly AllPagesQuickFilter[] = [
  { id: "journals", label: "Solo diarios", tone: "var(--ls-accent)" },
  { id: "pinned", label: "Solo fijadas", tone: "var(--ls-todo-color, var(--ls-accent))" },
  { id: "created-7d", label: "Creadas en 7 días", tone: "var(--ls-doing-color, var(--ls-accent))" },
  { id: "updated-7d", label: "Actualizadas en 7 días", tone: "var(--ls-done-color, var(--ls-accent))" },
  { id: "with-blocks", label: "Con bloques", tone: "var(--ls-accent)" },
];

export function pageBlockCount(page: PageData): number {
  return page.blocksLoaded === false
    ? page.blockCount ?? 0
    : getAllBlocksFlat(page.blocks).length;
}

/** Los filtros activos se combinan con AND. */
export function applyAllPagesQuickFilters(
  pages: readonly PageData[],
  active: readonly AllPagesQuickFilterId[],
  createdAtOf: (page: PageData) => number | null,
  now = Date.now()
): PageData[] {
  if (active.length === 0) return [...pages];
  const cutoff = now - 7 * DAY_MS;
  return pages.filter((page) => active.every((id) => {
    switch (id) {
      case "journals": return Boolean(page.isJournal);
      case "pinned": return Boolean(page.pinned);
      case "created-7d": {
        const ms = pageCreatedMs(page, createdAtOf);
        return ms !== null && ms >= cutoff;
      }
      case "updated-7d": {
        const ms = pageUpdatedMs(page);
        return ms !== null && ms >= cutoff;
      }
      case "with-blocks": return pageBlockCount(page) > 0;
      default: return true;
    }
  }));
}
