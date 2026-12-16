// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { ACCENT_COLORS } from "../store/appearance-preference";
import {
  SettingsEditorController,
  type SettingsEditorHost,
} from "./settings-editor";

function createHost(overrides: Partial<SettingsEditorHost> = {}): SettingsEditorHost {
  return {
    root: document.createElement("div"),
    appearance: {
      applyTheme: vi.fn(),
      cycleOption: vi.fn(),
      applyAccent: vi.fn(),
    },
    language: {
      setPreference: vi.fn(),
      updateButtons: vi.fn(),
    },
    vault: {
      refreshCards: vi.fn(),
      pickVault: vi.fn(),
    },
    maintenance: {
      clearReviewLog: vi.fn(),
      detectProgressCorruption: vi.fn(),
      repairProgressCorruption: vi.fn(),
    },
    updater: {
      checkForUpdates: vi.fn(),
      installAvailableUpdate: vi.fn(),
    },
    openSettings: vi.fn(),
    closeSettings: vi.fn(),
    closeSidebar: vi.fn(),
    reloadApp: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

function target(dataset: Record<string, string> = {}): HTMLElement {
  const element = document.createElement("button");
  Object.assign(element.dataset, dataset);
  return element;
}

function callOrder(fn: unknown): number {
  return vi.mocked(fn as (...args: never[]) => unknown).mock.invocationCallOrder[0];
}

describe("SettingsEditorController", () => {
  it("ignora las acciones que no son de la hoja", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    for (const action of ["reveal", "menu", "rate", undefined]) {
      expect(controller.handleSettingsAction(action, target())).toBe(false);
    }
    expect(host.openSettings).not.toHaveBeenCalled();
    expect(host.closeSettings).not.toHaveBeenCalled();
    expect(host.appearance.applyTheme).not.toHaveBeenCalled();
  });

  it("alterna la hoja según esté montada como sección", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("settings", target())).toBe(true);
    expect(host.openSettings).toHaveBeenCalledTimes(1);
    expect(host.closeSettings).not.toHaveBeenCalled();

    host.root.innerHTML =
      '<div data-section-view-body><div class="mobile-settings-editor"></div></div>';
    expect(controller.handleSettingsAction("settings", target())).toBe(true);
    expect(host.closeSettings).toHaveBeenCalledTimes(1);
    expect(host.openSettings).toHaveBeenCalledTimes(1);
  });

  it("cierra la hoja", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("close-settings", target())).toBe(true);
    expect(host.closeSettings).toHaveBeenCalledTimes(1);
  });

  it("cierra la hoja antes de recargar las tarjetas", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("refresh", target())).toBe(true);
    expect(host.vault.refreshCards).toHaveBeenCalledTimes(1);
    expect(callOrder(host.closeSettings)).toBeLessThan(callOrder(host.vault.refreshCards));
  });

  it("cierra la hoja antes de abrir el selector de bóveda", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("vault", target())).toBe(true);
    expect(host.vault.pickVault).toHaveBeenCalledTimes(1);
    expect(callOrder(host.closeSettings)).toBeLessThan(callOrder(host.vault.pickVault));
  });

  it("aplica el tema elegido y avisa", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("set-theme", target({ themeOption: "light" }))).toBe(true);
    expect(host.appearance.applyTheme).toHaveBeenLastCalledWith("light");
    expect(host.showToast).toHaveBeenLastCalledWith("Tema claro activado");
    controller.handleSettingsAction("set-theme", target({ themeOption: "dark" }));
    expect(host.appearance.applyTheme).toHaveBeenLastCalledWith("dark");
    expect(host.showToast).toHaveBeenLastCalledWith("Tema oscuro activado");
  });

  it("consume set-theme inválido sin tocar la apariencia", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("set-theme", target({ themeOption: "sepia" }))).toBe(true);
    expect(host.appearance.applyTheme).not.toHaveBeenCalled();
    expect(host.showToast).not.toHaveBeenCalled();
  });

  it("mueve los carruseles de tema y acento en la dirección correcta", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    controller.handleSettingsAction("theme-prev", target());
    expect(host.appearance.cycleOption).toHaveBeenLastCalledWith("[data-theme-option]", -1);
    controller.handleSettingsAction("theme-next", target());
    expect(host.appearance.cycleOption).toHaveBeenLastCalledWith("[data-theme-option]", 1);
    controller.handleSettingsAction("accent-prev", target());
    expect(host.appearance.cycleOption).toHaveBeenLastCalledWith("[data-accent-option]", -1);
    controller.handleSettingsAction("accent-next", target());
    expect(host.appearance.cycleOption).toHaveBeenLastCalledWith("[data-accent-option]", 1);
  });

  it("cambia el idioma solo si está soportado", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("set-lang", target({ lang: "en" }))).toBe(true);
    expect(host.language.setPreference).toHaveBeenCalledWith("en");
    expect(host.language.updateButtons).toHaveBeenCalledTimes(1);

    expect(controller.handleSettingsAction("set-lang", target({ lang: "fr" }))).toBe(true);
    expect(host.language.setPreference).toHaveBeenCalledTimes(1);
    expect(host.language.updateButtons).toHaveBeenCalledTimes(1);
  });

  it("aplica el acento elegido y avisa con su etiqueta", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    const [accent] = ACCENT_COLORS;
    expect(
      controller.handleSettingsAction("set-accent", target({ accentOption: accent.id }))
    ).toBe(true);
    expect(host.appearance.applyAccent).toHaveBeenCalledWith(accent.id);
    expect(host.showToast).toHaveBeenCalledWith(`Color de acento: ${accent.label}`);
  });

  it("consume set-accent inválido sin tocar la apariencia", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(
      controller.handleSettingsAction("set-accent", target({ accentOption: "neon" }))
    ).toBe(true);
    expect(host.appearance.applyAccent).not.toHaveBeenCalled();
    expect(host.showToast).not.toHaveBeenCalled();
  });

  it("delega el mantenimiento del progreso", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    controller.handleSettingsAction("clear-review-log", target());
    expect(host.maintenance.clearReviewLog).toHaveBeenCalledTimes(1);
    controller.handleSettingsAction("detect-progress", target());
    expect(host.maintenance.detectProgressCorruption).toHaveBeenCalledTimes(1);
    controller.handleSettingsAction("repair-progress", target());
    expect(host.maintenance.repairProgressCorruption).toHaveBeenCalledTimes(1);
  });

  it("delega el actualizador", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    controller.handleSettingsAction("check-updates", target());
    expect(host.updater.checkForUpdates).toHaveBeenCalledTimes(1);
    controller.handleSettingsAction("install-update", target());
    expect(host.updater.installAvailableUpdate).toHaveBeenCalledTimes(1);
  });

  it("recarga la app después de cerrar hoja y sidebar", () => {
    const host = createHost();
    const controller = new SettingsEditorController(host);
    expect(controller.handleSettingsAction("reload-app", target())).toBe(true);
    expect(host.reloadApp).toHaveBeenCalledTimes(1);
    expect(callOrder(host.closeSettings)).toBeLessThan(callOrder(host.closeSidebar));
    expect(callOrder(host.closeSidebar)).toBeLessThan(callOrder(host.reloadApp));
  });
});
