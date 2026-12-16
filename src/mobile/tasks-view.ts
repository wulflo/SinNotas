/**
 * Piezas de la sección de tareas de Mobile: etiqueta y ciclo de estado, y
 * tarjeta de una tarea. Extraídas de `review-app.ts`.
 */
import { translate } from "../i18n";
import type { KanbanStatus, KanbanTask } from "../types";
import { MOBILE_ICONS } from "./mobile-icons";

/** Tareas por página del listado Mobile. */
export const TASKS_PER_PAGE = 20;

export function taskStatusLabel(status: KanbanStatus): string {
  return status === "todo"
    ? translate("Por hacer")
    : status === "doing"
      ? translate("En progreso")
      : translate("Completadas");
}

/** Siguiente estado del ciclo por hacer → en progreso → completado. */
export function nextTaskStatus(status: KanbanStatus): KanbanStatus {
  const order: KanbanStatus[] = ["todo", "doing", "done"];
  return order[(order.indexOf(status) + 1) % order.length];
}

export interface TaskCardOptions {
  task: KanbanTask;
  /** Abre/cierra el menú de la tarea al pulsar la tarjeta. */
  onOpen(card: HTMLElement, task: KanbanTask): void;
}

/** Tarjeta de tarea con su nota de origen y fecha de vencimiento. */
export function createTaskCard(options: TaskCardOptions): HTMLElement {
  const { task, onOpen } = options;
  const card = document.createElement("button");
  card.type = "button";
  card.className = "mobile-task-card";

  const title = document.createElement("span");
  title.className = "mobile-task-card-title";
  title.textContent = task.text;

  const meta = document.createElement("span");
  meta.className = "mobile-task-card-meta";
  const source = document.createElement("span");
  source.innerHTML = MOBILE_ICONS.note;
  const sourceText = document.createElement("span");
  sourceText.textContent = task.pageTitle;
  source.append(sourceText);
  const due = document.createElement("span");
  due.innerHTML = MOBILE_ICONS.calendar;
  const dueText = document.createElement("span");
  dueText.textContent = task.dueDate
    ? new Date(`${task.dueDate}T00:00:00`).toLocaleDateString("es", {
        day: "2-digit",
        month: "short",
      })
    : translate("Sin fecha");
  due.appendChild(dueText);
  meta.append(source, due);

  card.append(title, meta);
  card.addEventListener("click", () => onOpen(card, task));
  return card;
}

export interface TaskChipHost {
  /** Solo se cicla dentro de la sección de tareas. */
  canCycle(): boolean;
  getStatus(): KanbanStatus;
  setStatus(status: KanbanStatus): void;
  resetPage(): void;
  updateChip(): void;
  refresh(): void;
}

/** Cicla el estado visible de la columna de tareas. */
export function cycleTaskStatus(host: TaskChipHost): void {
  if (!host.canCycle()) return;
  host.setStatus(nextTaskStatus(host.getStatus()));
  host.resetPage();
  host.updateChip();
  host.refresh();
}

/** Pinta la etiqueta del estado en el chip de la sección. */
export function renderTaskChip(element: HTMLElement | null, status: KanbanStatus): void {
  if (element) element.textContent = taskStatusLabel(status);
}
