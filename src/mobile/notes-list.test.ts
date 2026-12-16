// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderNotesList, type NotesListHost } from "./notes-list";

function host(overrides: Partial<NotesListHost> = {}): NotesListHost {
  const list = document.createElement("div");
  document.body.appendChild(list);
  const pagination = {
    container: document.createElement("div"),
    previous: document.createElement("button"),
    next: document.createElement("button"),
    info: document.createElement("span"),
  };
  return {
    getNotesList: () => list,
    getPagination: () => pagination,
    getPagesWithCards: () => ["Nota A", "Nota B"],
    getCardCount: () => 1,
    getSearch: () => "",
    isCollapsed: () => false,
    getRequestedPage: () => 1,
    setPagination: vi.fn(),
    appendRow: vi.fn(),
    nextRenderToken: () => 1,
    isCurrentToken: () => true,
    ...overrides,
  };
}

describe("renderNotesList", () => {
  it("pagina y pinta las filas del árbol", () => {
    const options = host();
    renderNotesList(options);
    expect(options.setPagination).toHaveBeenCalledWith(1, 1);
    expect(options.getPagination().container.hidden).toBe(true);
    expect(options.getPagination().info.textContent).toBe("Página 1 de 1");
    expect(options.appendRow).toHaveBeenCalledTimes(2);
  });

  it("avisa si la bóveda no tiene notas con tarjetas", () => {
    const options = host({ getPagesWithCards: () => [] });
    renderNotesList(options);
    expect(options.getNotesList().textContent).toContain("No hay notas con tarjetas");
    expect(options.appendRow).not.toHaveBeenCalled();
  });

  it("avisa si la búsqueda no coincide", () => {
    const options = host({ getSearch: () => "zzz" });
    renderNotesList(options);
    expect(options.getNotesList().textContent).toContain("Ningún mazo ni nota coincide");
  });

  it("descarta lotes de un render obsoleto", () => {
    const options = host({ isCurrentToken: () => false });
    renderNotesList(options);
    expect(options.appendRow).not.toHaveBeenCalled();
  });
});
