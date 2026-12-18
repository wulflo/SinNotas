/**
 * Panel «Apariencia» de Ajustes (Desktop): tema, acento, tipografía, fuentes
 * del sistema, ancho de página y tamaños de texto.
 *
 * Se extrajo de `desktop.ts` con un `Host` para el menú de Ajustes y los
 * refrescos de vistas que dependen de la tipografía.
 */
import { settingsElement } from "./settings-dom";
import { applyThemeChange } from "../theme-transition";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { currentLanguage, onLanguageChange, translate } from "../i18n";
import type { TypographyType } from "../types";
import {
  isAccentColor,
  readAccentPreference,
  readThemePreference,
  writeAccentPreference,
  writeThemePreference,
  type AccentColor,
} from "../store/appearance-preference";
import {
  DEFAULT_FONT_SIZES,
  FONT_SIZE_DEFINITIONS,
  applyFontSizes,
  fontSizeDefinition,
  mobileFontScale,
  readFontSizes,
  resetFontSizes,
  writeFontSize,
  type FontSizeKey,
} from "../typography";
import { syncNativeScrollbarTheme } from "../ui/native-scrollbar";
import { showToast } from "../ui/toast";
import { syncCustomSelect } from "../views/custom-select";

export interface AppearancePanelHost {
  /** Menú de Ajustes donde viven los controles. */
  getSettingsMenu(): HTMLElement;
  refreshConceptMapTypography(): void;
  refreshGraph(): void;
  /** Mantiene el control de tamaño de la tarjeta en sintonía. */
  syncFlashcardTextSize(value: number): void;
}

let host: AppearancePanelHost | null = null;

function getHost(): AppearancePanelHost {
  if (!host) throw new Error("appearance-panel: falta configureAppearancePanel()");
  return host;
}

let btnThemeSwitch: HTMLButtonElement | null = null;
let pageWidthSlider: HTMLInputElement | null = null;
let pageWidthValue: HTMLOutputElement | null = null;
let typographyControls: HTMLDivElement | null = null;
let btnResetTypography: HTMLButtonElement | null = null;
let systemFontSelect: HTMLSelectElement | null = null;

const FALLBACK_SYSTEM_FONTS = [
  "Arial",
  "Calibri",
  "Cambria",
  "Cantarell",
  "Comic Sans MS",
  "Consolas",
  "Courier New",
  "DejaVu Sans",
  "DejaVu Serif",
  "Georgia",
  "Helvetica",
  "Inter",
  "Liberation Sans",
  "Liberation Serif",
  "Noto Sans",
  "Open Sans",
  "Roboto",
  "Segoe UI",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Ubuntu",
  "Verdana",
];

let systemFontsLoadStarted = false;

export function configureAppearancePanel(next: AppearancePanelHost): void {
  host = next;
  btnThemeSwitch = settingsElement("btn-theme-switch") as HTMLButtonElement | null;
  pageWidthSlider = settingsElement("page-width-slider") as HTMLInputElement | null;
  pageWidthValue = settingsElement("page-width-value") as HTMLOutputElement | null;
  typographyControls = settingsElement("typography-controls") as HTMLDivElement | null;
  btnResetTypography = settingsElement("btn-reset-typography") as HTMLButtonElement | null;
  systemFontSelect = settingsElement("system-font-select") as HTMLSelectElement | null;
  wireAppearanceActions();
  // Aviso de calidad de traducción: solo para idiomas sin revisión nativa.
  const updateLanguageNotice = (): void => {
    const notice = settingsElement("language-notice");
    if (notice) notice.hidden = !["ko", "zh", "hi"].includes(currentLanguage());
  };
  updateLanguageNotice();
  onLanguageChange(updateLanguageNotice);
}

/** Enumera fuentes nativas solo cuando el usuario abre Apariencia. */
export function ensureSystemFontsLoaded(): void {
  if (systemFontsLoadStarted) return;
  systemFontsLoadStarted = true;
  void loadSystemFonts();
}

async function loadSystemFonts(): Promise<void> {
  if (!systemFontSelect) return;

  let families: string[] = [];

  // En Tauri `queryLocalFonts` no existe: el backend enumera las fuentes
  // nativas (fontconfig en Linux/macOS y el registro en Windows).
  if (isTauri()) {
    try {
      families = await invoke<string[]>("list_system_fonts");
    } catch (error) {
      console.warn("No se pudieron enumerar las fuentes nativas:", error);
    }
  }

  // Navegadores compatibles con Font Access API (modo web).
  if (families.length === 0 && "queryLocalFonts" in window) {
    try {
      // @ts-ignore - queryLocalFonts no está en los tipos estándar todavía.
      const fonts = await (window as any).queryLocalFonts();
      fonts.forEach((font: any) => {
        if (typeof font.family === "string" && font.family.trim()) {
          families.push(font.family.trim());
        }
      });
    } catch (error) {
      console.warn("No se pudieron cargar las fuentes locales:", error);
    }
  }

  if (families.length === 0) families = [...FALLBACK_SYSTEM_FONTS];

  const sortedFamilies = Array.from(new Set(families))
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  systemFontSelect.querySelectorAll("option[data-system-font]").forEach((option) => option.remove());
  // Un único fragmento evita cientos de reflows al insertar la lista completa.
  const fragment = document.createDocumentFragment();
  sortedFamilies.forEach((family) => {
    const option = document.createElement("option");
    option.value = family;
    option.textContent = family;
    option.dataset.systemFont = "true";
    fragment.appendChild(option);
  });
  systemFontSelect.appendChild(fragment);

  // La fuente elegida se aplica al arrancar aunque el sistema no la enumere:
  // el CSS usará esa familia o su fallback si ya no está instalada.
  const savedSystemFont = localStorage.getItem("sinnotas-system-font");
  if (savedSystemFont) {
    if (!sortedFamilies.includes(savedSystemFont)) {
      const option = document.createElement("option");
      option.value = savedSystemFont;
      option.textContent = savedSystemFont;
      option.dataset.systemFont = "true";
      systemFontSelect.appendChild(option);
    }
    systemFontSelect.value = savedSystemFont;
    syncCustomSelect(systemFontSelect);
    applySystemFont(savedSystemFont);
  }

  systemFontSelect.addEventListener("change", () => {
    const selectedFont = systemFontSelect!.value;
    if (selectedFont) {
      applySystemFont(selectedFont);
      localStorage.setItem("sinnotas-system-font", selectedFont);
      getHost().getSettingsMenu().querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
        btn.classList.remove("active");
      });
      showToast(`${translate("Tipografía del sistema aplicada")}: ${selectedFont}`);
    } else {
      localStorage.removeItem("sinnotas-system-font");
      setFont("sans");
    }
  });
}

function applySystemFont(fontFamily: string): void {
  document.documentElement.style.setProperty("--ls-system-font", `"${fontFamily}", system-ui, -apple-system, BlinkMacSystemFont, sans-serif`);
  document.documentElement.setAttribute("data-font", "system");
  localStorage.setItem("sinnotas-font", "system");
  getHost().getSettingsMenu().querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === "system");
  });
  getHost().refreshConceptMapTypography();
  getHost().refreshGraph();
}

function setTheme(isLight: boolean, animate = true): void {
  const apply = (): void => {
    if (isLight) {
      document.documentElement.setAttribute("data-theme", "light");
      writeThemePreference(localStorage, "light");
    } else {
      document.documentElement.removeAttribute("data-theme");
      writeThemePreference(localStorage, "dark");
    }
    syncNativeScrollbarTheme();
  };
  if (animate) applyThemeChange(apply);
  else apply();
  // El switch es solo iconos (sol/luna): no escribir textContent desde JS,
  // borraría los SVG. El estado lo expone `aria-checked`.
  if (btnThemeSwitch) btnThemeSwitch.setAttribute("aria-checked", String(isLight));
}

function setAccent(accent: AccentColor, animate = true): void {
  const menu = getHost().getSettingsMenu();
  const apply = (): void => {
    document.documentElement.setAttribute("data-accent", accent);
    writeAccentPreference(localStorage, accent);
    syncNativeScrollbarTheme();
  };
  if (animate) applyThemeChange(apply);
  else apply();
  menu.querySelectorAll<HTMLButtonElement>("[data-accent-option]").forEach((button) => {
    const selected = button.dataset.accentOption === accent;
    button.setAttribute("aria-pressed", String(selected));
    button.classList.toggle("active", selected);
  });
  const accentLabel = settingsElement("accent-carousel-label");
  if (accentLabel) {
    accentLabel.textContent =
      menu
        .querySelector<HTMLElement>(`[data-accent-option="${accent}"]`)
        ?.getAttribute("aria-label") ?? accent;
  }
}

function setFont(font: TypographyType): void {
  document.documentElement.setAttribute("data-font", font);
  localStorage.setItem("sinnotas-font", font);

  if (font !== "system") {
    document.documentElement.style.removeProperty("--ls-system-font");
    localStorage.removeItem("sinnotas-system-font");
    if (systemFontSelect) {
      systemFontSelect.value = "";
      syncCustomSelect(systemFontSelect);
    }
  }

  getHost().getSettingsMenu().querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.font === font);
  });
  getHost().refreshConceptMapTypography();
  getHost().refreshGraph();
}

/**
 * Ancho del "box" de Editor, Diarios y Todas las páginas, como porcentaje del
 * ancho disponible de la interfaz (no de un número fijo de píxeles). Así las
 * tres vistas crecen con la ventana y el ajustador es siempre relativo.
 */
function setPageWidth(value: number): void {
  const clamped = Math.max(50, Math.min(100, value));
  const percent = 50 + Math.round((clamped - 50) / 5) * 5;
  document.documentElement.style.setProperty("--ls-page-width", `${percent}%`);
  if (pageWidthSlider) pageWidthSlider.value = String(percent);
  if (pageWidthValue) pageWidthValue.value = `${percent} %`;
  localStorage.setItem("sinnotas-page-width", String(percent));
}

/** Convierte el antiguo valor en píxeles guardado antes de usar porcentajes. */
function migrateLegacyPageWidth(saved: number): number {
  if (!Number.isFinite(saved) || saved <= 0) return 100;
  if (saved <= 100) return saved;
  const available = Math.max(600, document.querySelector(".main-container")?.clientWidth || window.innerWidth);
  return Math.min(100, Math.max(50, Math.round((saved / available) * 20) * 5));
}

let currentFontSizes = readFontSizes();

export function getFontSize(key: FontSizeKey): number {
  return currentFontSizes[key];
}

/** Escribe un tamaño, lo aplica y refresca los controles; devuelve el acotado. */
export function setFontSize(key: FontSizeKey, value: number): number {
  const clamped = writeFontSize(key, value);
  currentFontSizes[key] = clamped;
  applyFontSizes(currentFontSizes);
  refreshFontSizeControls();
  return clamped;
}

/** Cada tamaño muestra su propio botón de restaurar cuando difiere del default. */
function syncResetTypographyVisibility(): void {
  const keys = Object.keys(DEFAULT_FONT_SIZES) as FontSizeKey[];
  typographyControls
    ?.querySelectorAll<HTMLButtonElement>("[data-font-size-reset]")
    .forEach((button) => {
      const key = button.dataset.fontSizeReset as FontSizeKey;
      button.hidden = currentFontSizes[key] === DEFAULT_FONT_SIZES[key];
    });
  if (btnResetTypography) {
    btnResetTypography.hidden = !keys.some(
      (key) => currentFontSizes[key] !== DEFAULT_FONT_SIZES[key]
    );
  }
}

function renderFontSizeControls(): void {
  if (!typographyControls) return;
  const fragment = document.createDocumentFragment();
  FONT_SIZE_DEFINITIONS.forEach((definition) => {
    const row = document.createElement("label");
    row.className = "typography-control";
    row.dataset.fontSizeRow = definition.key;

    const name = document.createElement("span");
    name.textContent = translate(definition.label);

    const input = document.createElement("input");
    input.type = "range";
    input.min = String(definition.min);
    input.max = String(definition.max);
    input.step = String(definition.step);
    input.value = String(currentFontSizes[definition.key]);
    input.dataset.fontSizeInput = definition.key;
    input.setAttribute("aria-label", translate(definition.label));

    const unitLabel = definition.unit === "em" ? "em" : "px";
    const output = document.createElement("output");
    output.dataset.fontSizeOutput = definition.key;
    output.value = `${currentFontSizes[definition.key]} ${unitLabel}`;

    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "btn-icon font-size-reset";
    reset.dataset.fontSizeReset = definition.key;
    reset.title = `Restaurar ${translate(definition.label)}`;
    reset.setAttribute("aria-label", reset.title);
    reset.innerHTML =
      '<svg class="shortcut-reset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/></svg>';
    reset.addEventListener("click", (event) => {
      event.preventDefault();
      writeFontSize(definition.key, DEFAULT_FONT_SIZES[definition.key]);
      currentFontSizes[definition.key] = DEFAULT_FONT_SIZES[definition.key];
      refreshFontSizeControls();
      showToast(translate("Tamaños de texto restaurados"));
    });

    const valueWrap = document.createElement("span");
    valueWrap.className = "typography-control-value";
    valueWrap.append(output, reset);

    input.addEventListener("input", () => {
      currentFontSizes[definition.key] = writeFontSize(
        definition.key,
        Number(input.value)
      );
      // Actualizar solo la variable afectada evita reescribir las otras 10
      // en cada movimiento del slider, lo que provocaba bloqueos.
      const def = fontSizeDefinition(definition.key);
      document.documentElement.style.setProperty(
        def.cssVariable,
        def.unit === "em"
          ? String(currentFontSizes[definition.key])
          : `${currentFontSizes[definition.key]}px`
      );
      if (definition.key === "ui") {
        const scale = mobileFontScale(currentFontSizes.ui);
        document.documentElement.style.setProperty("--ls-font-scale", String(scale));
        document.documentElement.style.setProperty("--mobile-font-scale", String(scale));
      }
      output.value = `${currentFontSizes[definition.key]} ${unitLabel}`;
      syncResetTypographyVisibility();
    });

    row.append(name, input, valueWrap);
    fragment.appendChild(row);
  });

  typographyControls.replaceChildren(fragment);
  applyFontSizes(currentFontSizes);
  syncResetTypographyVisibility();
}

export function refreshFontSizeControls(): void {
  if (!typographyControls) return;
  currentFontSizes = readFontSizes();
  typographyControls
    .querySelectorAll<HTMLInputElement>("[data-font-size-input]")
    .forEach((input) => {
      const key = input.dataset.fontSizeInput as FontSizeKey | undefined;
      if (!key) return;
      const value = currentFontSizes[key];
      const unitLabel = fontSizeDefinition(key).unit === "em" ? "em" : "px";
      input.value = String(value);
      const output = typographyControls!.querySelector<HTMLOutputElement>(
        `[data-font-size-output="${key}"]`
      );
      if (output) output.value = `${value} ${unitLabel}`;
    });
  applyFontSizes(currentFontSizes);
  getHost().syncFlashcardTextSize(currentFontSizes.flashcardText);
  syncResetTypographyVisibility();
}

function initTypographySettings(): void {
  currentFontSizes = readFontSizes();
  renderFontSizeControls();
  btnResetTypography?.addEventListener("click", () => {
    resetFontSizes();
    refreshFontSizeControls();
    showToast(translate("Tamaños de texto restaurados"));
  });
}

/** Aplica las preferencias guardadas de tema, acento, fuente, ancho y tamaños. */
export function initAppearanceSettings(): void {
  // Una instalación nueva arranca en claro; las preferencias ya guardadas
  // por el usuario se respetan.
  const savedTheme = readThemePreference(localStorage) ?? "light";
  setTheme(savedTheme === "light", false);

  // Preferencia obsoleta retirada: se limpia el valor heredado.
  localStorage.removeItem("sinnotas-visual");
  document.documentElement.removeAttribute("data-visual");

  const savedAccent = readAccentPreference(localStorage);
  setAccent(savedAccent ?? "blue", false);

  const savedFont = (localStorage.getItem("sinnotas-font") as TypographyType) || "sans";
  if (savedFont === "system") {
    const savedSystemFont = localStorage.getItem("sinnotas-system-font");
    if (savedSystemFont) {
      applySystemFont(savedSystemFont);
      if (systemFontSelect) {
        systemFontSelect.value = savedSystemFont;
        syncCustomSelect(systemFontSelect);
      }
    } else {
      setFont("sans");
    }
  } else {
    setFont(savedFont);
  }

  const savedPageWidth = Number(localStorage.getItem("sinnotas-page-width"));
  setPageWidth(migrateLegacyPageWidth(savedPageWidth));

  initTypographySettings();

  // El control de intensidad del resplandor se retiró: se limpia el valor
  // guardado para que vuelva a su intensidad por defecto (1).
  localStorage.removeItem("sinnotas-glow-intensity");
}

/** La etiqueta del carrusel sigue a la muestra activa. */
export function syncAccentLabel(): void {
  const menu = getHost().getSettingsMenu();
  const active = menu.querySelector<HTMLElement>("[data-accent-option].active");
  const label = settingsElement("accent-carousel-label");
  if (label) label.textContent = active?.getAttribute("aria-label") ?? "";
}

function wireAppearanceActions(): void {
  const menu = getHost().getSettingsMenu();

  btnThemeSwitch?.addEventListener("click", () => {
    const isLight = document.documentElement.getAttribute("data-theme") === "light";
    setTheme(!isLight);
  });

  menu.querySelectorAll<HTMLButtonElement>("[data-accent-option]").forEach((button) => {
    button.addEventListener("click", () => {
      const accent = button.dataset.accentOption;
      if (isAccentColor(accent)) setAccent(accent);
    });
  });

  // El carrusel de acento reutiliza los botones existentes: las flechas hacen
  // clic en la muestra siguiente/anterior.
  const cycleAccent = (delta: 1 | -1): void => {
    const options = [...menu.querySelectorAll<HTMLButtonElement>("[data-accent-option]")];
    if (options.length === 0) return;
    const index = options.findIndex((option) => option.classList.contains("active"));
    options[((index < 0 ? 0 : index) + delta + options.length) % options.length].click();
    syncAccentLabel();
  };
  // Delegación: el menú de Ajustes es estable y las flechas pueden montarse
  // después de este punto.
  menu.addEventListener("click", (event) => {
    const target =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("#accent-prev, #accent-next")
        : null;
    if (!target) return;
    cycleAccent(target.id === "accent-next" ? 1 : -1);
  });

  syncAccentLabel();
  window.addEventListener("load", syncAccentLabel, { once: true });
  const accentLabelObserver = new MutationObserver(syncAccentLabel);
  menu.querySelectorAll("[data-accent-option]").forEach((option) =>
    accentLabelObserver.observe(option, { attributes: true, attributeFilter: ["class"] })
  );

  pageWidthSlider?.addEventListener("input", () => {
    setPageWidth(Number(pageWidthSlider!.value));
  });

  menu.querySelectorAll<HTMLButtonElement>(".font-option-btn[data-font]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const font = btn.dataset.font as TypographyType;
      if (font) setFont(font);
    });
  });
}
