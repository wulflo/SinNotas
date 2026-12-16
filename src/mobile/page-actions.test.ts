// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import {
  createNewPageNote,
  renameCurrentPage,
  type CreatePageHost,
  type RenamePageHost,
} from "./page-actions";

const page = (id: string, title: string): PageData => ({ id, title, path: `${title}.md`, blocks: [] });

function renameHost(overrides: Partial<RenamePageHost> = {}): RenamePageHost & { input: HTMLInputElement } {
  const input = document.createElement("input");
  input.value = "Nuevo título";
  return {
    input,
    getPages: () => [page("p-1", "Nota")],
    getEditingId: () => "p-1",
    getTitleInput: () => input,
    renamePage: vi.fn(async () => true),
    getVaultPages: () => [page("p-1", "Nuevo título")],
    setPages: vi.fn(),
    refreshSection: vi.fn(),
    ...overrides,
  };
}

describe("renameCurrentPage", () => {
  it("renombra, actualiza la lista y refresca", async () => {
    const host = renameHost();
    await renameCurrentPage(host);
    expect(host.renamePage).toHaveBeenCalledWith("p-1", "Nuevo título");
    expect(host.setPages).toHaveBeenCalledWith([page("p-1", "Nuevo título")]);
    expect(host.refreshSection).toHaveBeenCalled();
  });

  it("si falla restaura el título anterior", async () => {
    const host = renameHost({ renamePage: vi.fn(async () => false) });
    await renameCurrentPage(host);
    expect(host.input.value).toBe("Nota");
    expect(host.refreshSection).not.toHaveBeenCalled();
  });

  it("con el mismo título no llama a la bóveda", async () => {
    const host = renameHost({ getEditingId: () => "p-1" });
    host.input.value = "  Nota  ";
    await renameCurrentPage(host);
    expect(host.renamePage).not.toHaveBeenCalled();
    expect(host.input.value).toBe("Nota");
  });
});

describe("createNewPageNote", () => {
  it("busca un título único y abre la nota", () => {
    const existing = new Set(["Nueva nota", "Nueva nota 2"]);
    const created = page("p-9", "Nueva nota 3");
    const host: CreatePageHost = {
      getPageByTitle: (title) => (existing.has(title) ? page("x", title) : undefined),
      createPage: vi.fn(() => created),
      setPages: vi.fn(),
      getPages: () => [created],
      render: vi.fn(),
      openSidebarSection: vi.fn(),
      openPageEditor: vi.fn(),
    };
    createNewPageNote(host);
    expect(host.createPage).toHaveBeenCalledWith("Nueva nota 3");
    expect(host.setPages).toHaveBeenCalledWith([created]);
    expect(host.render).toHaveBeenCalled();
    expect(host.openSidebarSection).toHaveBeenCalledWith("pages");
    expect(host.openPageEditor).toHaveBeenCalledWith(created);
  });
});
