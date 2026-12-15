/**
 * Limpieza de tareas completadas antiguas en Mobile. Extraída de `review-app.ts`.
 */
import { translate } from "../i18n";
import type { PageData } from "../types";
import { KanbanManager } from "../views/kanban-view";
import { completedTasksToRemove, groupTasksByPage } from "../views/kanban-cleanup";
import { findNodeLocation, removeBlocks } from "../editor/tree-engine";

export interface CleanTasksHost {
  getPages(): PageData[];
  getVersionView(): { getStructural(): number; getPageVersion(page: PageData): number };
  /** Confirmación con el mensaje ya compuesto. */
  confirm(message: string): Promise<boolean>;
  savePage(page: PageData): Promise<void>;
  showToast(message: string): void;
  refresh(): void;
}

export async function cleanCompletedTasks(
  days: 7 | 30,
  host: CleanTasksHost
): Promise<void> {
    const candidates = completedTasksToRemove(
      new KanbanManager().scanTasks(host.getPages(), host.getVersionView()).filter((task) => task.status === "done"),
      days,
      Date.now()
    );
    if (candidates.length === 0) {
      host.showToast(translate("No hay tareas completadas hace más de ese tiempo"));
      return;
    }
    const cleanConfirmed = await host.confirm(
      `¿Borrar ${candidates.length} tareas completadas hace más de ${days} días?`
    );
    if (!cleanConfirmed) return;

    {
      for (const [pageId, tasks] of groupTasksByPage(candidates, host.getPages().map((page) => page.id))) {
        const page = host.getPages().find((candidate) => candidate.id === pageId);
        if (!page) continue;
        const ids = tasks
          .filter((task) => {
            const location = findNodeLocation(page.blocks, task.blockId);
            return Boolean(location && /^DONE\s/i.test(location.parentList[location.index].content));
          })
          .map((task) => task.blockId);
        if (ids.length === 0) continue;
        page.blocks = removeBlocks(page.blocks, new Set(ids));
        await host.savePage(page);
      }
      host.showToast(translate("Tareas completadas borradas"));
      host.refresh();
    }
  }

