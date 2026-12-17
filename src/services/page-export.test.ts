import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import {
  exportFileName,
  exportPageAsPlainText,
  exportPagesAsPlainText,
  movePageBelow,
  selectionExportFileName,
  sortPagesForExport,
  swapPage,
} from "./page-export";

function page(title: string): PageData {
  return {
    id: "p-1",
    title,
    path: `pages/${title}.md`,
    blocks: [{ id: "b-1", type: "text", content: "Hola **mundo**", children: [] }],
  };
}

describe("exportFileName", () => {
  it("sanea caracteres inválidos y conserva el título", () => {
    expect(exportFileName("Mi nota")).toBe("Mi nota.txt");
    expect(exportFileName('a/b:c*?"<>|')).toBe("a_b_c______.txt");
  });

  it("cae a «pagina» si no queda nada", () => {
    expect(exportFileName("")).toBe("pagina.txt");
    expect(exportFileName("///")).toBe("___.txt");
  });
});

describe("exportPageAsPlainText", () => {
  it("ruta nativa: avisa solo si se guardó", async () => {
    const notify = vi.fn();
    const download = vi.fn();
    const saveNative = vi.fn(async () => null);
    await exportPageAsPlainText(page("Nota"), { saveNative, download, notify });
    expect(saveNative).toHaveBeenCalledWith(expect.stringContaining("Hola"), "Nota.txt");
    expect(notify).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();

    const saved = vi.fn(async () => "/tmp/Nota.txt");
    await exportPageAsPlainText(page("Nota"), { saveNative: saved, download, notify });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("texto plano"));
  });

  it("web: descarga y avisa con el nombre", async () => {
    const notify = vi.fn();
    const download = vi.fn();
    await exportPageAsPlainText(page("Otra"), { download, notify });
    expect(download).toHaveBeenCalledWith(expect.any(String), "Otra.txt");
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("Otra.txt"));
  });
});

describe("exportPagesAsPlainText", () => {
  it("con una sola nota delega en la exportación individual", async () => {
    const notify = vi.fn();
    const download = vi.fn();
    await exportPagesAsPlainText([page("Única")], { download, notify });
    expect(download).toHaveBeenCalledTimes(1);
    expect(download).toHaveBeenCalledWith(expect.any(String), "Única.txt");
  });

  it("con varias notas genera un único archivo combinado con todos los títulos", async () => {
    const notify = vi.fn();
    const download = vi.fn();
    await exportPagesAsPlainText([page("Uno"), page("Dos")], { download, notify });
    expect(download).toHaveBeenCalledTimes(1);
    const [contents, fileName] = download.mock.calls[0];
    expect(fileName).toBe(selectionExportFileName(2));
    expect(contents).toContain("Uno");
    expect(contents).toContain("Dos");
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("2"));
  });

  it("ruta nativa: un solo diálogo y aviso solo si se guardó", async () => {
    const notify = vi.fn();
    const download = vi.fn();
    const saveNative = vi.fn(async () => "/tmp/SinNotas-3-notas.txt");
    await exportPagesAsPlainText([page("A"), page("B"), page("C")], {
      saveNative,
      download,
      notify,
    });
    expect(saveNative).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("texto plano"));
  });

  it("sin selección no hace nada", async () => {
    const download = vi.fn();
    const notify = vi.fn();
    await exportPagesAsPlainText([], { download, notify });
    expect(download).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });
});

describe("exportPagesAsPlainText con precarga", () => {
  it("ordena alfabéticamente con sortPagesForExport (números naturales, sin mayúsculas)", () => {
    const sorted = sortPagesForExport([page("Zeta"), page("alfa"), page("Nota 10"), page("Nota 2")]);
    expect(sorted.map((p) => p.title)).toEqual(["alfa", "Nota 2", "Nota 10", "Zeta"]);
  });

  it("respeta el orden recibido: la vista decide alfabético o manual", async () => {
    const download = vi.fn();
    await exportPagesAsPlainText([page("Zeta"), page("alfa")], { download, notify: vi.fn() });
    const contents = download.mock.calls[0][0] as string;
    expect(contents.indexOf("Zeta")).toBeLessThan(contents.indexOf("alfa"));
  });

  it("swapPage intercambia posiciones y movePageBelow inserta debajo", () => {
    const pages = [page("A"), page("B"), page("C"), page("D")];
    expect(swapPage(pages, 0, 2).map((p) => p.title)).toEqual(["C", "B", "A", "D"]);
    expect(swapPage(pages, 3, 1).map((p) => p.title)).toEqual(["A", "D", "C", "B"]);
    expect(movePageBelow(pages, 0, 2).map((p) => p.title)).toEqual(["B", "C", "A", "D"]);
    expect(movePageBelow(pages, 3, 1).map((p) => p.title)).toEqual(["A", "B", "D", "C"]);
    // Sin cambio o fuera de rango no altera nada.
    expect(swapPage(pages, 1, 1).map((p) => p.title)).toEqual(["A", "B", "C", "D"]);
    expect(swapPage(pages, 0, 9).map((p) => p.title)).toEqual(["A", "B", "C", "D"]);
    expect(movePageBelow(pages, 2, 2).map((p) => p.title)).toEqual(["A", "B", "C", "D"]);
    // No mutan la lista original.
    expect(pages.map((p) => p.title)).toEqual(["A", "B", "C", "D"]);
  });

  it("precarga por lotes, cede el hilo y reporta progreso", async () => {
    const download = vi.fn();
    const loadPage = vi.fn(async (p: PageData) => p);
    const yieldControl = vi.fn(async () => {});
    const progress: Array<[number, number]> = [];
    await exportPagesAsPlainText(
      [page("A"), page("B"), page("C"), page("D"), page("E")],
      {
        download,
        notify: vi.fn(),
        loadPage,
        yieldControl,
        onProgress: (done, total) => progress.push([done, total]),
      },
      { batchSize: 2 }
    );
    expect(loadPage).toHaveBeenCalledTimes(5);
    // 5 notas en lotes de 2 → cesión tras el 1.º y el 2.º lote, no tras el último.
    expect(yieldControl).toHaveBeenCalledTimes(2);
    expect(progress[progress.length - 1]).toEqual([5, 5]);
    expect(download).toHaveBeenCalledTimes(1);
  });

  it("cuenta solo las notas que se pudieron cargar", async () => {
    const download = vi.fn();
    const loadPage = vi.fn(async (p: PageData) => (p.title === "B" ? null : p));
    await exportPagesAsPlainText([page("A"), page("B")], {
      download,
      notify: vi.fn(),
      loadPage,
    });
    expect(download.mock.calls[0][1]).toBe(selectionExportFileName(1));
  });
});
