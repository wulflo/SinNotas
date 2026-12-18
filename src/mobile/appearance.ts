/**
 * Tema, acento y tamaño de texto de Mobile: aplica y persiste las preferencias
 * y refleja el estado en los controles. Extraído de `review-app.ts`.
 */
import {
  DEFAULT_ACCENT,
  isAccentColor,
  readAccentPreference,
  writeAccentPreference,
  writeThemePreference,
  type AccentColor,
} from "../store/appearance-preference";
import { applyThemeChange } from "../theme-transition";
import { hexToHsl } from "./review-helpers";
import { bestTextOn } from "./contrast";
import {
  applyFontSizes,
  applyStoredFontFamily,
  clampFontSize,
  readFontSize,
  readFontSizes,
  writeFontSize,
} from "../typography";

export type MobileTheme = "light" | "dark";

export interface AppearanceElements {
  root: HTMLElement;
  themeOptions: HTMLElement;
  accentGrid: HTMLElement;
  fontSizeInput: HTMLInputElement;
  fontSizeValue: HTMLOutputElement;
  cardFontValue: HTMLOutputElement;
  cardFontDecrease: HTMLButtonElement;
  cardFontIncrease: HTMLButtonElement;
}

export interface AppearanceHost {
  /** Recalcula los tonos del cajón lateral según el acento/tema. */
  refreshDrawerTones(): void;
}

export class MobileAppearance {
  private accent: AccentColor = DEFAULT_ACCENT;

  constructor(
    private readonly elements: AppearanceElements,
    private readonly host: AppearanceHost
  ) {}

  getAccent(): AccentColor {
    return this.accent;
  }

  applyTheme(theme: MobileTheme, persist = true): void {
    const apply = (): void => {
      if (theme === "light") {
        document.documentElement.setAttribute("data-theme", "light");
      } else {
        document.documentElement.removeAttribute("data-theme");
      }
      if (persist) {
        try {
          writeThemePreference(localStorage, theme);
        } catch {
          // El cambio visual sigue funcionando aunque no se pueda persistir.
        }
      }
      this.host.refreshDrawerTones();
      this.applyOnAccentColor();
    };
    // Solo el cambio interactivo se anima; el arranque aplica el tema directo.
    if (persist) applyThemeChange(apply);
    else apply();
    this.elements.themeOptions
      .querySelectorAll<HTMLButtonElement>("[data-theme-option]")
      .forEach((button) => {
        const selected = button.dataset.themeOption === theme;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
      });
  }

  /**
   * Elige el texto del logo sobre el degradado de acento midiendo contraste:
   * un acento claro pide tinta oscura y uno oscuro, texto blanco.
   */
  private applyOnAccentColor(): void {
    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue("--mobile-accent").trim();
    const strong = styles.getPropertyValue("--mobile-accent-strong").trim();
    document.documentElement.style.setProperty(
      "--mobile-on-accent",
      bestTextOn([accent, strong].filter(Boolean))
    );
  }

  /** Avanza la opción activa de un grupo (carruseles de tema/acento). */
  cycleOption(selector: string, delta: 1 | -1): void {
    const options = [...this.elements.root.querySelectorAll<HTMLButtonElement>(selector)];
    if (options.length === 0) return;
    const activeIndex = options.findIndex((option) => option.classList.contains("is-active"));
    const next = ((activeIndex < 0 ? 0 : activeIndex) + delta + options.length) % options.length;
    options[next].click();
  }

  readStoredAccent(): AccentColor {
    try {
      const stored = readAccentPreference(localStorage);
      if (isAccentColor(stored)) return stored;
    } catch {
      // Algunos WebViews pueden bloquear localStorage; se usa el color por defecto.
    }
    return DEFAULT_ACCENT;
  }

  applyAccent(accent: AccentColor, persist = true): void {
    this.accent = accent;
    const apply = (): void => {
      document.documentElement.setAttribute("data-accent", accent);
      if (persist) {
        try {
          writeAccentPreference(localStorage, accent);
        } catch {
          // El cambio visual sigue funcionando aunque no se pueda persistir.
        }
      }
      this.host.refreshDrawerTones();
      this.applyOnAccentColor();
    };
    // Solo el cambio interactivo se anima; el arranque aplica el acento directo.
    if (persist) applyThemeChange(apply);
    else apply();
    this.elements.accentGrid
      .querySelectorAll<HTMLButtonElement>("[data-accent-option]")
      .forEach((button) => {
        const selected = button.dataset.accentOption === accent;
        button.setAttribute("aria-pressed", String(selected));
        button.classList.toggle("is-active", selected);
      });
  }

  applyStoredFontSizes(): void {
    // La APK comparte las preferencias de tipografía con el escritorio.
    applyStoredFontFamily();
    const sizes = readFontSizes();
    applyFontSizes(sizes);
    this.elements.fontSizeInput.value = String(sizes.ui);
    this.elements.fontSizeValue.value = `${sizes.ui} px`;
    this.syncCardTextSizeControls(sizes.flashcardText);
  }

  /** Refleja el tamaño de tarjeta en el indicador y los límites de − / +. */
  syncCardTextSizeControls(value: number): void {
    this.elements.cardFontValue.value = `${value} em`;
    this.elements.cardFontDecrease.disabled = value <= 0.8;
    this.elements.cardFontIncrease.disabled = value >= 3;
  }

  /** Ajusta el tamaño del texto de la tarjeta desde el propio repaso (T13). */
  nudgeCardTextSize(delta: number): void {
    const current = readFontSize("flashcardText");
    const next = clampFontSize("flashcardText", current + delta);
    if (next === current) return;
    writeFontSize("flashcardText", next);
    this.applyStoredFontSizes();
  }
}

/** Tema del sistema según la preferencia de color del SO. */
export function systemTheme(matchesLight?: boolean): MobileTheme {
  const light = matchesLight ?? Boolean(window.matchMedia?.("(prefers-color-scheme: light)")?.matches);
  return light ? "light" : "dark";
}

/** Tono del botón `index` de la sidebar: rota el matiz 5° por posición. */
export function drawerTone(accentHex: string, index: number): string {
  const [hue, saturation, lightness] = hexToHsl(accentHex);
  return `hsl(${(hue + index * 5) % 360} ${saturation}% ${lightness}%)`;
}
