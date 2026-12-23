import { describe, expect, it } from "vitest";
import type { TrashedNote } from "../tauri/commands";
import {
  TRASH_PAGE_SIZE,
  filterTrashEntries,
  paginateTrash,
} from "./trash-list";

function entry(index: number, title = `Nota ${index}`, path = `pages/Nota ${index}.md`): TrashedNote {
  return { file: `${index}-nota.md`, title, originalPath: path, deletedAtMs: index, size: 10 };
}

const entries = Array.from({ length: 23 }, (_, index) => entry(index + 1));

describe("filterTrashEntries", () => {
  it("sin consulta devuelve todo y no muta el original", () => {
    const result = filterTrashEntries(entries, "   ");
    expect(result).toHaveLength(23);
    expect(result).not.toBe(entries);
  });

  it("busca por título y ruta con todos los tokens", () => {
    expect(filterTrashEntries(entries, "nota 2").map((item) => item.title)).toEqual([
      "Nota 2",
      "Nota 12",
      "Nota 20",
      "Nota 21",
      "Nota 22",
      "Nota 23",
    ]);
    expect(filterTrashEntries(entries, "pages/nota 12.md")).toHaveLength(1);
    expect(filterTrashEntries(entries, "zzz")).toEqual([]);
  });
});

describe("paginateTrash", () => {
  it("acota la página y devuelve la ventana", () => {
    const first = paginateTrash(entries, 1);
    expect(first.items).toHaveLength(TRASH_PAGE_SIZE);
    expect(first.totalPages).toBe(3);
    expect(first.total).toBe(23);
    expect(first.items[0].title).toBe("Nota 1");

    const last = paginateTrash(entries, 99);
    expect(last.page).toBe(3);
    expect(last.items).toHaveLength(3);

    expect(paginateTrash(entries, 0).page).toBe(1);
    expect(paginateTrash([], 5)).toMatchObject({ page: 1, totalPages: 1, items: [] });
  });
});
