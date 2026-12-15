import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import { exportFileName, exportPageAsPlainText } from "./page-export";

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
