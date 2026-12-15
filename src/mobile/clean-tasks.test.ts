import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import { cleanCompletedTasks, type CleanTasksHost } from "./clean-tasks";

function page(doneAt = "2026-11-01T10:00:00.000Z"): PageData {
  return {
    id: "p-1",
    title: "Nota",
    path: "nota.md",
    blocks: [
      {
        id: "b-1",
        type: "text",
        content: `DONE tarea vieja\ndone-at:: ${doneAt}`,
        children: [],
      },
    ],
  };
}

function host(pages: PageData[], confirmed: boolean): CleanTasksHost {
  return {
    getPages: () => pages,
    getVersionView: () => ({ getStructural: () => 1, getPageVersion: () => 1 }),
    confirm: vi.fn(async () => confirmed),
    savePage: vi.fn(async () => undefined),
    showToast: vi.fn(),
    refresh: vi.fn(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:00:00"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("limpieza de tareas completadas", () => {
  it("borra las antiguas tras confirmar", async () => {
    const pages = [page()];
    const options = host(pages, true);
    await cleanCompletedTasks(30, options);
    expect(options.confirm).toHaveBeenCalled();
    expect(options.savePage).toHaveBeenCalled();
    expect(pages[0].blocks.some((block) => block.id === "b-1")).toBe(false);
    expect(pages[0].blocks[0]?.content).toBe("");
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("borradas"));
    expect(options.refresh).toHaveBeenCalled();
  });

  it("no borra si se cancela", async () => {
    const pages = [page()];
    const options = host(pages, false);
    await cleanCompletedTasks(30, options);
    expect(options.savePage).not.toHaveBeenCalled();
    expect(pages[0].blocks).toHaveLength(1);
  });

  it("avisa si no hay candidatas", async () => {
    const options = host([page("2026-12-14T10:00:00.000Z")], true);
    await cleanCompletedTasks(7, options);
    expect(options.confirm).not.toHaveBeenCalled();
    expect(options.showToast).toHaveBeenCalledWith(expect.stringContaining("No hay tareas"));
  });
});
