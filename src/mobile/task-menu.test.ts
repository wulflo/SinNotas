// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KanbanTask, PageData } from "../types";
import { TaskMenuController, type TaskMenuHost } from "./task-menu";

function page(): PageData {
  return {
    id: "p-1",
    title: "Nota",
    path: "notes/Nota.md",
    blocks: [
      { id: "b-1", type: "text", content: "TODO Comprar #card\ncard-s:: 1", children: [] },
    ],
  };
}

function task(overrides: Partial<KanbanTask> = {}): KanbanTask {
  return {
    id: "t-1",
    text: "Comprar #card",
    content: "TODO Comprar #card\ncard-s:: 1",
    pageTitle: "Nota",
    blockId: "b-1",
    status: "todo",
    ...overrides,
  } as KanbanTask;
}

function host(pages: PageData[]): TaskMenuHost {
  return {
    updateBlockContent: vi.fn(async () => undefined),
    getPageByTitle: (title) => pages.find((item) => item.title === title),
    savePage: vi.fn(async () => undefined),
    refresh: vi.fn(),
  };
}

const items = (): string[] =>
  [...document.querySelectorAll(".mobile-task-menu-item")].map((item) => item.textContent.trim());

const clickItem = (label: string): void => {
  [...document.querySelectorAll<HTMLElement>(".mobile-task-menu-item")]
    .find((item) => item.textContent?.includes(label))
    ?.click();
};

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("TaskMenuController", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("abre el menú con estados, editar y borrar", () => {
    const controller = new TaskMenuController();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    controller.open(anchor, task(), host([page()]));
    expect(controller.isOpenFor("t-1")).toBe(true);
    expect(items()).toEqual([
      "Por hacer",
      "En progreso",
      "Completadas",
      "Editar texto",
      "Borrar tarea",
    ]);
    expect(
      [...document.querySelectorAll(".mobile-task-menu-item.is-current")].map((item) =>
        item.textContent.trim()
      )
    ).toEqual(["Por hacer"]);
    controller.close();
    expect(controller.isOpenFor("t-1")).toBe(false);
  });

  it("cambiar de estado actualiza el bloque y refresca", async () => {
    const controller = new TaskMenuController();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    const options = host([page()]);
    controller.open(anchor, task(), options);
    clickItem("En progreso");
    await flush();
    expect(options.updateBlockContent).toHaveBeenCalledWith(
      "Nota",
      "b-1",
      expect.stringContaining("DOING")
    );
    expect(options.refresh).toHaveBeenCalled();
  });

  it("editar conserva prefijo y propiedades", async () => {
    const controller = new TaskMenuController();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    const options = host([page()]);
    controller.open(anchor, task(), options);
    clickItem("Editar texto");
    await flush();
    const input = document.querySelector<HTMLInputElement>(".mobile-task-menu input");
    expect(input?.value).toBe("Comprar #card");
    expect(input).toBeTruthy();
    if (input) input.value = "Vender #card";
    clickItem("Guardar");
    await flush();
    expect(options.updateBlockContent).toHaveBeenCalledWith(
      "Nota",
      "b-1",
      "TODO Vender #card\ncard-s:: 1"
    );
  });

  it("borrar quita el bloque y guarda la nota", async () => {
    const controller = new TaskMenuController();
    const anchor = document.createElement("button");
    document.body.appendChild(anchor);
    const pages = [page()];
    const options = host(pages);
    controller.open(anchor, task(), options);
    clickItem("Borrar tarea");
    await flush();
    expect(options.savePage).toHaveBeenCalled();
    expect(pages[0].blocks).toHaveLength(0);
    expect(options.savePage).toHaveBeenCalledWith(pages[0]);
  });
});
