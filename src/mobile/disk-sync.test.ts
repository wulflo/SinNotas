import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const app = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");
const pageEditorSheet = readFileSync(
  fileURLToPath(new URL("./page-editor-sheet.ts", import.meta.url)),
  "utf8"
);
const sync = app.match(/private async syncFromDiskIfIdle\(\): Promise<void> \{[\s\S]*?\n  \}/)?.[0] ?? "";
const saveEditor = app.match(/private async saveEditor\(\): Promise<void> \{[\s\S]*?\n  \}/)?.[0] ?? "";

describe("Mobile: sincronización desde disco al volver a la app", () => {
  it("no recarga la bóveda con el editor de nota abierto", () => {
    expect(sync).toContain("!this.refs.pageSheet.hidden");
  });

  it("no recarga mientras haya guardados diferidos o IPC en vuelo", () => {
    expect(sync).toContain("this.vault.hasPendingWork()");
  });

  it("vierte los guardados pendientes antes de releer del disco", () => {
    expect(sync).toContain("await this.vault.flushPendingFileOperations()");
    expect(indexOfNeedle(sync, "flushPendingFileOperations")).toBeLessThan(
      indexOfNeedle(sync, "loadVault")
    );
  });

  it("al cerrar el editor de nota se escriben los cambios diferidos", () => {
    // El cierre vive en el módulo; review-app conecta el flush real del vault.
    expect(app).toContain("flush: () => this.vault.flushPendingFileOperations()");
    expect(pageEditorSheet).toContain("void host.flush();");
  });

  it("el guardado explícito propaga errores antes de cerrar el editor", () => {
    expect(saveEditor).toContain("await this.vault.savePage(page, true)");
    expect(saveEditor.indexOf("savePage(page, true)")).toBeLessThan(
      saveEditor.indexOf("this.closeEditor()")
    );
  });
});

function indexOfNeedle(haystack: string, needle: string): number {
  const index = haystack.indexOf(needle);
  if (index < 0) throw new Error(`Falta ${needle} en syncFromDiskIfIdle`);
  return index;
}
