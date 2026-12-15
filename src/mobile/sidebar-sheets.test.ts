// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { SidebarSheets, type SidebarSheetsHost, type SidebarSheetsRefs } from "./sidebar-sheets";

function setup() {
  const root = document.createElement("div");
  root.innerHTML = `
    <div data-section-view hidden><div data-section-view-body></div></div>
    <div class="mobile-main"></div>
    <div class="mobile-content"></div>`;
  document.body.appendChild(root);
  const refs: SidebarSheetsRefs = {
    sectionChip: document.createElement("div"),
    sectionChipName: document.createElement("span"),
    reviewControls: document.createElement("div"),
    settingsSheet: document.createElement("div"),
    fsrsSheet: document.createElement("div"),
    decksSheet: document.createElement("div"),
  };
  const classes: Array<[HTMLElement, string]> = [
    [refs.settingsSheet, "mobile-settings-editor"],
    [refs.fsrsSheet, "mobile-fsrs-editor"],
    [refs.decksSheet, "mobile-decks-editor"],
  ];
  for (const [sheet, className] of classes) {
    const editor = document.createElement("section");
    editor.className = `mobile-editor ${className}`;
    sheet.appendChild(editor);
  }
  let sheets!: SidebarSheets;
  const host: SidebarSheetsHost = {
    root,
    closeSidebar: vi.fn(),
    // En la app real cierra la sección y aparca las hojas.
    closeSection: vi.fn(() => sheets.park()),
    syncOverlayState: vi.fn(),
    syncSidebarActive: vi.fn(),
    updateTaskChip: vi.fn(),
    setCurrentSection: vi.fn(),
  };
  sheets = new SidebarSheets(refs, host);
  return { sheets, refs, host, root };
}

describe("SidebarSheets", () => {
  it("monta el editor en la sección y marca el estado", () => {
    const { sheets, refs, host, root } = setup();
    sheets.mount(refs.settingsSheet, "Ajustes", "settings");
    expect(host.setCurrentSection).toHaveBeenCalledWith("settings");
    expect(host.closeSidebar).toHaveBeenCalled();
    expect(root.querySelector("[data-section-view]")?.hasAttribute("hidden")).toBe(false);
    expect(root.querySelector("[data-section-view-body] .mobile-settings-editor")).toBeTruthy();
    expect(refs.sectionChipName.textContent).toBe("Ajustes");
    expect(refs.sectionChip.hidden).toBe(false);
    expect(refs.reviewControls.hidden).toBe(true);
    expect(refs.settingsSheet.hidden).toBe(true);
  });

  it("desmonta devolviendo el editor a su scrim", () => {
    const { sheets, refs, host } = setup();
    sheets.mount(refs.settingsSheet, "Ajustes", "settings");
    sheets.unmount(refs.settingsSheet);
    expect(refs.settingsSheet.querySelector(".mobile-settings-editor")).toBeTruthy();
    expect(host.closeSection).toHaveBeenCalled();
  });

  it("aparca las hojas montadas en el cuerpo", () => {
    const { sheets, refs, root } = setup();
    const body = root.querySelector("[data-section-view-body]")!;
    for (const sheet of [refs.settingsSheet, refs.fsrsSheet, refs.decksSheet]) {
      body.appendChild(sheet.querySelector(".mobile-editor")!);
    }
    sheets.park();
    expect(body.childElementCount).toBe(0);
    expect(refs.settingsSheet.querySelector(".mobile-settings-editor")).toBeTruthy();
    expect(refs.fsrsSheet.querySelector(".mobile-fsrs-editor")).toBeTruthy();
    expect(refs.decksSheet.querySelector(".mobile-decks-editor")).toBeTruthy();
  });
});
