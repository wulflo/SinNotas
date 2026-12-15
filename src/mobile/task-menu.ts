/**
 * Menú contextual de una tarea en Mobile: cambiar estado, editar el texto o
 * borrarla. Extraído de `review-app.ts`.
 */
import { splitBlockProperties } from "../editor/flashcard-markers";
import { findNodeLocation } from "../editor/tree-engine";
import { translate } from "../i18n";
import type { KanbanStatus, KanbanTask, PageData } from "../types";
import { KanbanManager } from "../views/kanban-view";
import { MOBILE_ICONS } from "./mobile-icons";
import { taskStatusLabel } from "./tasks-view";

export interface TaskMenuHost {
  updateBlockContent(pageTitle: string, blockId: string, content: string): Promise<void>;
  getPageByTitle(title: string): PageData | undefined;
  savePage(page: PageData): Promise<void>;
  /** Vuelve a pintar la sección tras un cambio. */
  refresh(): void;
}

export class TaskMenuController {
  private menu: HTMLElement | null = null;
  private outside: ((event: PointerEvent) => void) | null = null;

  isOpenFor(taskId: string): boolean {
    return this.menu?.dataset.taskId === taskId;
  }

  close(): void {
    this.menu?.remove();
    this.menu = null;
    if (this.outside) {
      document.removeEventListener("pointerdown", this.outside, true);
      this.outside = null;
    }
  }

  open(card: HTMLElement, task: KanbanTask, host: TaskMenuHost): void {
    this.close();
    const menu = document.createElement("div");
    menu.className = "mobile-task-menu";
    menu.dataset.taskId = task.id;
    // El menú vive fuera del <button> de la tarjeta: si estuviera dentro, el
    // clic en sus botones burbujeaba a la tarjeta y volvía a abrirlo.
    menu.addEventListener("click", (event) => event.stopPropagation());

    const statuses: KanbanStatus[] = ["todo", "doing", "done"];
    statuses.forEach((status) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mobile-task-menu-item";
      button.innerHTML = MOBILE_ICONS.check;
      button.append(taskStatusLabel(status));
      if (status === task.status) button.classList.add("is-current");
      button.addEventListener("click", () => {
        void host
          .updateBlockContent(
            task.pageTitle,
            task.blockId,
            KanbanManager.formatBlockWithStatus(task.content, status)
          )
          .then(() => host.refresh());
      });
      menu.appendChild(button);
    });

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "mobile-task-menu-item";
    edit.innerHTML = MOBILE_ICONS.editor;
    edit.append(translate("Editar texto"));
    edit.addEventListener("click", () => {
      menu.replaceChildren();
      const input = document.createElement("input");
      input.type = "text";
      input.value = task.text;
      const save = document.createElement("button");
      save.type = "button";
      save.className = "mobile-task-menu-item";
      save.textContent = translate("Guardar");
      save.addEventListener("click", () => {
        const text = input.value.trim();
        if (!text) return;
        // Conservar el prefijo de estado: sin él el bullet deja de ser tarea
        // y desaparece de la vista al guardar.
        const prefix = task.content.match(/^\s*(TODO|LATER|DOING|NOW|DONE)\s+/i)?.[1] ?? "TODO";
        const { properties } = splitBlockProperties(task.content);
        const next = `${prefix} ${text}${properties.length ? `\n${properties.join("\n")}` : ""}`;
        void host
          .updateBlockContent(task.pageTitle, task.blockId, next)
          .then(() => host.refresh());
      });
      menu.append(input, save);
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "mobile-task-menu-item danger";
    remove.innerHTML = MOBILE_ICONS.trash;
    remove.append(translate("Borrar tarea"));
    remove.addEventListener("click", () => {
      const page = host.getPageByTitle(task.pageTitle);
      if (!page) return;
      const location = findNodeLocation(page.blocks, task.blockId);
      if (!location) return;
      location.parentList.splice(location.index, 1);
      void host.savePage(page).then(() => host.refresh());
    });

    menu.append(edit, remove);
    this.mount(menu, card);
  }

  /** Coloca el menú junto a su ancla y lo cierra al tocar fuera. */
  mount(menu: HTMLElement, anchor: HTMLElement): void {
    this.close();
    menu.addEventListener("click", (event) => event.stopPropagation());
    anchor.after(menu);
    this.menu = menu;
    this.outside = (event) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menu.contains(target) || anchor.contains(target)) return;
      this.close();
    };
    document.addEventListener("pointerdown", this.outside, true);
  }
}
