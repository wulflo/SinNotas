// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { UpdateState } from "../services/updater";
import { UpdateSettingsView, type UpdateSettingsRefs } from "./update-settings";

function refs(): UpdateSettingsRefs {
  const el = <T extends HTMLElement>(tag = "div"): T => document.createElement(tag) as T;
  return {
    updateBlock: el(),
    updateCurrentVersion: el(),
    updateAvailable: el(),
    updateNewVersion: el(),
    updateCheckButton: el<HTMLButtonElement>("button"),
    updateInstallButton: el<HTMLButtonElement>("button"),
    updateStatus: el(),
    updateProgress: el<HTMLProgressElement>("progress"),
    updateProgressLabel: el(),
    updateNotesWrap: el(),
    updateNotes: el(),
  };
}

const state = (overrides: Partial<UpdateState>): UpdateState =>
  ({
    status: "idle",
    currentVersion: "",
    newVersion: null,
    notes: "",
    progress: null,
    receivedBytes: 0,
    totalBytes: 0,
    message: null,
    apkFileName: null,
    ...overrides,
  }) as UpdateState;

describe("UpdateSettingsView", () => {
  it("pinta versión, estado, progreso y notas", () => {
    const elements = refs();
    const view = new UpdateSettingsView(elements, () => undefined);
    view.render(
      state({
        status: "downloading",
        currentVersion: "0.8.0",
        newVersion: "0.9.0",
        notes: "Novedades",
        progress: 0.5,
        receivedBytes: 1024,
        totalBytes: 2048,
        message: "Descargando",
      })
    );
    expect(elements.updateCurrentVersion.textContent).toBe("0.8.0");
    expect(elements.updateAvailable.hidden).toBe(false);
    expect(elements.updateInstallButton.hidden).toBe(true);
    expect(elements.updateCheckButton.disabled).toBe(true);
    expect(elements.updateProgress.hidden).toBe(false);
    expect(elements.updateProgress.value).toBe(0.5);
    expect(elements.updateProgressLabel.textContent).toContain("50 %");
    expect(elements.updateNotesWrap.hidden).toBe(false);
    expect(elements.updateNotes.textContent).toBe("Novedades");
    expect(elements.updateStatus.textContent).toBe("Descargando");
  });

  it("avisa una sola vez al terminar o fallar", () => {
    const toast = vi.fn();
    const view = new UpdateSettingsView(refs(), toast);
    const ready = state({ status: "ready", message: "Actualización lista" });
    view.render(ready);
    view.render(ready);
    expect(toast).toHaveBeenCalledTimes(1);
    view.render(state({ status: "error", message: "Falló" }));
    expect(toast).toHaveBeenCalledTimes(2);
  });
});
