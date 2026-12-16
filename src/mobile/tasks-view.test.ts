// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { KanbanTask } from "../types";
import { createTaskCard, cycleTaskStatus, nextTaskStatus, renderTaskChip, taskStatusLabel } from "./tasks-view";

function task(overrides: Partial<KanbanTask> = {}): KanbanTask {
  return {
    id: "t-1",
    text: "Programar la sesión",
    pageTitle: "Diarios",
    blockId: "b-1",
    status: "todo",
    ...overrides,
  } as KanbanTask;
}

describe("estado de tareas", () => {
  it("etiqueta los tres estados", () => {
    expect(taskStatusLabel("todo")).toBe("Por hacer");
    expect(taskStatusLabel("doing")).toBe("En progreso");
    expect(taskStatusLabel("done")).toBe("Completadas");
  });

  it("cicla todo → doing → done → todo", () => {
    expect(nextTaskStatus("todo")).toBe("doing");
    expect(nextTaskStatus("doing")).toBe("done");
    expect(nextTaskStatus("done")).toBe("todo");
  });
});

describe("createTaskCard", () => {
  it("pinta título, nota y vencimiento", () => {
    const card = createTaskCard({
      task: task({ dueDate: "2026-12-03" }),
      onOpen: () => undefined,
    });
    expect(card.className).toBe("mobile-task-card");
    expect(card.querySelector(".mobile-task-card-title")?.textContent).toBe("Programar la sesión");
    expect(card.textContent).toContain("Diarios");
    expect(card.textContent).toContain("03");
  });

  it("sin fecha muestra el texto propio y avisa al abrir", () => {
    const onOpen = vi.fn();
    const card = createTaskCard({ task: task(), onOpen });
    expect(card.textContent).toContain("Sin fecha");
    card.click();
    expect(onOpen).toHaveBeenCalledWith(card, expect.objectContaining({ id: "t-1" }));
  });
});

describe("chip y ciclo de estado", () => {
  it("pinta la etiqueta del estado", () => {
    const chip = document.createElement("span");
    renderTaskChip(chip, "doing");
    expect(chip.textContent).toBe("En progreso");
    renderTaskChip(null, "todo");
  });

  it("cicla el estado y refresca solo dentro de tareas", () => {
    const calls: string[] = [];
    const host = {
      canCycle: () => true,
      getStatus: () => "todo" as const,
      setStatus: (status: string) => calls.push("status:" + status),
      resetPage: () => calls.push("page"),
      updateChip: () => calls.push("chip"),
      refresh: () => calls.push("refresh"),
    };
    cycleTaskStatus(host);
    expect(calls).toEqual(["status:doing", "page", "chip", "refresh"]);

    calls.length = 0;
    cycleTaskStatus({ ...host, canCycle: () => false });
    expect(calls).toEqual([]);
  });
});
