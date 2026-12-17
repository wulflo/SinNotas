// @vitest-environment happy-dom
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { setLanguagePreference } from "../i18n";
import {
  configureAppearancePanel,
  ensureSystemFontsLoaded,
  getFontSize,
  initAppearanceSettings,
  setFontSize,
  type AppearancePanelHost,
} from "./appearance-panel";

const fixture = `
  <div id="settings-dropdown-menu">
    <button id="btn-theme-switch" role="switch" aria-checked="false"></button>
    <button data-accent-option="blue" aria-label="Azul"></button>
    <button data-accent-option="green" aria-label="Verde"></button>
    <button id="accent-prev"></button>
    <button id="accent-next"></button>
    <span id="accent-carousel-label"></span>
    <input id="page-width-slider" type="range" min="50" max="100" step="5" value="100" />
    <output id="page-width-value"></output>
    <div id="typography-controls"></div>
    <button id="btn-reset-typography"></button>
    <select id="system-font-select"><option value="">--</option></select>
    <button class="font-option-btn" data-font="sans"></button>
    <button class="font-option-btn" data-font="serif"></button>
    <p id="language-notice" hidden></p>
  </div>
`;

const host = {
  getSettingsMenu: () => document.getElementById("settings-dropdown-menu") as HTMLElement,
  refreshConceptMapTypography: vi.fn(),
  refreshGraph: vi.fn(),
  syncFlashcardTextSize: vi.fn(),
};

const root = (): HTMLElement => document.documentElement;

beforeAll(() => {
  document.body.innerHTML = fixture;
  configureAppearancePanel(host as unknown as AppearancePanelHost);
});

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  root().removeAttribute("data-theme");
  root().removeAttribute("data-accent");
  root().removeAttribute("data-font");
  root().style.removeProperty("--ls-page-width");
});

describe("panel Apariencia", () => {
  it("el switch de tema alterna claro/oscuro y persiste", () => {
    document.getElementById("btn-theme-switch")?.click();
    expect(root().getAttribute("data-theme")).toBe("light");
    expect(localStorage.getItem("sinnotas-theme")).toBe("light");
    document.getElementById("btn-theme-switch")?.click();
    expect(root().hasAttribute("data-theme")).toBe(false);
    expect(localStorage.getItem("sinnotas-theme")).toBe("dark");
  });

  it("las muestras de acento aplican color, estado activo y etiqueta", () => {
    document.querySelector<HTMLButtonElement>('[data-accent-option="green"]')?.click();
    expect(root().getAttribute("data-accent")).toBe("green");
    expect(document.querySelector('[data-accent-option="green"]')?.classList.contains("active")).toBe(true);
    expect(document.getElementById("accent-carousel-label")?.textContent).toBe("Verde");
    expect(localStorage.getItem("sinnotas-accent")).toBe("green");
  });

  it("el deslizador de ancho de página escribe la variable y la preferencia", () => {
    const slider = document.getElementById("page-width-slider") as HTMLInputElement;
    slider.value = "80";
    slider.dispatchEvent(new Event("input"));
    expect(root().style.getPropertyValue("--ls-page-width")).toBe("80%");
    expect(localStorage.getItem("sinnotas-page-width")).toBe("80");
  });

  it("los botones de tipografía cambian la fuente del editor", () => {
    document.querySelector<HTMLButtonElement>('.font-option-btn[data-font="serif"]')?.click();
    expect(root().getAttribute("data-font")).toBe("serif");
    expect(host.refreshGraph).toHaveBeenCalled();
  });

  it("escribe y lee tamaños de texto sincronizando la tarjeta", () => {
    expect(setFontSize("flashcardText", 1.5)).toBe(1.5);
    expect(getFontSize("flashcardText")).toBe(1.5);
    expect(host.syncFlashcardTextSize).toHaveBeenCalledWith(1.5);
  });

  it("aplica las preferencias guardadas al arrancar", () => {
    localStorage.setItem("sinnotas-theme", "dark");
    localStorage.setItem("sinnotas-accent", "green");
    localStorage.setItem("sinnotas-font", "mono");
    localStorage.setItem("sinnotas-page-width", "60");
    initAppearanceSettings();
    expect(root().hasAttribute("data-theme")).toBe(false);
    expect(root().getAttribute("data-accent")).toBe("green");
    expect(root().getAttribute("data-font")).toBe("mono");
    expect(root().style.getPropertyValue("--ls-page-width")).toBe("60%");
  });

  it("enumera las fuentes del sistema una sola vez con el respaldo incluido", async () => {
    ensureSystemFontsLoaded();
    ensureSystemFontsLoaded();
    await vi.waitFor(() =>
      expect(document.querySelectorAll('#system-font-select option[data-system-font]').length).toBeGreaterThan(10)
    );
    expect(
      document.querySelector<HTMLOptionElement>('#system-font-select option[data-system-font]')?.value
    ).toBe("Arial");
  });

  it("muestra el aviso de traducción solo para ko/zh/hi", () => {
    const notice = document.getElementById("language-notice") as HTMLElement;
    for (const [language, expected] of [["es", true], ["en", true], ["ko", false], ["zh", false], ["hi", false]] as const) {
      setLanguagePreference(language);
      expect(notice.hidden, `idioma ${language}`).toBe(expected);
    }
    setLanguagePreference("es");
  });
});
