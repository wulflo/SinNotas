/**
 * Markup y despacho de acciones de la hoja de Ajustes de Mobile. Extraído de
 * `review-app.ts`: los ids y `data-*` son el contrato que consulta
 * `review-app.ts` en `refs`, y `SettingsEditorController` atiende los clics de
 * la hoja mientras el host expone las operaciones de la app.
 */
import {
  INTERFACE_LANGUAGE_OPTIONS,
  LANGUAGE_AUTO_LABEL,
  type LanguagePreference,
} from "../i18n";
import {
  ACCENT_COLORS,
  isAccentColor,
  type AccentColor,
} from "../store/appearance-preference";
import { fontSizeDefinition, readFontSize } from "../typography";
import type { MobileTheme } from "./appearance";
import { MOBILE_ICONS } from "./mobile-icons";

export function settingsEditorTemplate(): string {
  return `
      <div class="mobile-editor-scrim" data-settings-sheet hidden>
        <section class="mobile-editor mobile-settings-editor" role="dialog" aria-modal="true" aria-labelledby="mobile-settings-title">
          <header class="mobile-editor-header">
            <h2 id="mobile-settings-title">Ajustes</h2>
            <button class="mobile-icon-button" type="button" data-action="close-settings" aria-label="Cerrar ajustes" title="Cerrar ajustes">${MOBILE_ICONS.close}</button>
          </header>

          <div class="mobile-appearance-pair">
            <div class="mobile-appearance-block">
              <h3 class="mobile-appearance-title">Tema</h3>
              <div class="mobile-carousel" role="group" aria-label="Tema">
                <button class="mobile-carousel-arrow" type="button" data-action="theme-prev" aria-label="Tema anterior">${MOBILE_ICONS.arrowLeft}</button>
                <div class="mobile-theme-options" data-theme-options role="group" aria-label="Tema">
                  <button class="mobile-theme-option" type="button" data-action="set-theme" data-theme-option="light" aria-pressed="false">
                    <span aria-hidden="true">${MOBILE_ICONS.sun}</span>
                    <small>Claro</small>
                  </button>
                  <button class="mobile-theme-option" type="button" data-action="set-theme" data-theme-option="dark" aria-pressed="false">
                    <span aria-hidden="true">${MOBILE_ICONS.moon}</span>
                    <small>Oscuro</small>
                  </button>
                </div>
                <button class="mobile-carousel-arrow" type="button" data-action="theme-next" aria-label="Tema siguiente">${MOBILE_ICONS.arrowRight}</button>
              </div>
              <p class="mobile-editor-hint mobile-theme-hint">Elige el tema de la app. Se guarda solo en este dispositivo.</p>
            </div>

            <div class="mobile-appearance-block">
              <h3 class="mobile-appearance-title">Color de acento</h3>
              <div class="mobile-carousel" role="group" aria-label="Colores de acento">
                <button class="mobile-carousel-arrow" type="button" data-action="accent-prev" aria-label="Color anterior">${MOBILE_ICONS.arrowLeft}</button>
                <div class="mobile-accent-grid" data-accent-grid role="group" aria-label="Colores de acento">
                  ${ACCENT_COLORS.map(({ id, label }) => `
                    <button class="mobile-accent-option" type="button" data-action="set-accent" data-accent-option="${id}" aria-label="${label}" title="${label}" aria-pressed="false">
                      <span class="mobile-accent-swatch" data-accent-swatch="${id}" aria-hidden="true"></span>
                      <small>${label}</small>
                    </button>
                  `).join("")}
                </div>
                <button class="mobile-carousel-arrow" type="button" data-action="accent-next" aria-label="Color siguiente">${MOBILE_ICONS.arrowRight}</button>
              </div>
              <p class="mobile-editor-hint">El color se guarda solo en este dispositivo.</p>
            </div>
          </div>

          <h3 class="mobile-appearance-title">Tamaño de texto global</h3>
          <label class="mobile-font-size-control" for="mobile-font-size">
            <input id="mobile-font-size" type="range" min="${fontSizeDefinition("ui").min}" max="${fontSizeDefinition("ui").max}" step="${fontSizeDefinition("ui").step}" value="${readFontSize("ui")}" data-mobile-font-size />
            <output data-mobile-font-size-value for="mobile-font-size">${readFontSize("ui")} px</output>
          </label>
          <p class="mobile-editor-hint">Todos los textos de la app se adaptan a este tamaño.</p>

          <h3 class="mobile-appearance-title">Idioma</h3>
          <div class="mobile-lang-options">
            <button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="auto">${LANGUAGE_AUTO_LABEL}</button>
            ${INTERFACE_LANGUAGE_OPTIONS.map((option) => '<button class="mobile-lang-option" type="button" data-action="set-lang" data-lang="' + option.id + '">' + option.label + '</button>').join("")}
          </div>
          <p class="mobile-editor-hint">El idioma se guarda en este dispositivo.</p>
          <p class="mobile-editor-hint" lang="en" data-i18n-skip>“Some translations may contain errors. English and Spanish are the reference languages.”</p>

          <div data-update-block>
            <h3 class="mobile-appearance-title">Actualizaciones</h3>
            <div class="mobile-update-card" data-update-section>
              <div class="mobile-update-row">
                <span>Versión instalada</span>
                <strong data-update-current-version>—</strong>
              </div>
              <div class="mobile-update-row" data-update-available hidden>
                <span>Nueva versión</span>
                <strong data-update-new-version>—</strong>
              </div>
              <div class="mobile-settings-actions">
                <button class="mobile-secondary" type="button" data-action="check-updates">Buscar actualizaciones</button>
                <button class="mobile-primary" type="button" data-action="install-update" data-update-install hidden>Descargar APK</button>
              </div>
              <progress class="mobile-update-progress" data-update-progress max="1" value="0" hidden></progress>
              <span class="mobile-update-progress-label" data-update-progress-label hidden></span>
              <p class="mobile-editor-hint mobile-update-status" data-update-status role="status" aria-live="polite"></p>
              <details class="mobile-update-notes" data-update-notes hidden>
                <summary>Notas de la versión</summary>
                <pre data-update-notes-content></pre>
              </details>
            </div>
            <p class="mobile-editor-hint">Sin Notas solo consulta GitHub cuando pulsás el botón. El APK se guarda en Descargas/SinNotas; abrilo desde un gestor de archivos para instalarlo.</p>
          </div>

          <h3 class="mobile-appearance-title">Bóveda y mantenimiento</h3>
          <div class="mobile-settings-actions">
            <button class="mobile-secondary" type="button" data-action="vault">Cambiar bóveda</button>
            <button class="mobile-secondary" type="button" data-action="refresh">Actualizar tarjetas</button>
            <button class="mobile-secondary" type="button" data-action="detect-progress" data-i18n="Detectar archivos de progreso corruptos">Detectar archivos de progreso corruptos</button>
            <button class="mobile-secondary" type="button" data-action="repair-progress" data-i18n="Regenerar archivos de progreso">Regenerar archivos de progreso</button>
            <button class="mobile-secondary" type="button" data-action="reload-app">Recargar aplicación</button>
            <button class="mobile-secondary" type="button" data-action="clear-review-log" data-i18n="Borrar historial de repasos">Borrar historial de repasos</button>
          </div>
          <p class="mobile-editor-hint" id="mobile-progress-maintenance-status" role="status" aria-live="polite"></p>
        </section>
      </div>

  `;
}

/** Apariencia: tema, carruseles y acento de la hoja de Ajustes. */
export interface SettingsAppearanceHost {
  applyTheme(theme: MobileTheme): void;
  /** Avanza el carrusel indicado como si se pulsara la opción siguiente/anterior. */
  cycleOption(selector: string, delta: 1 | -1): void;
  applyAccent(accent: AccentColor): void;
}

export interface SettingsLanguageHost {
  setPreference(language: LanguagePreference): void;
  updateButtons(): void;
}

/** Bóveda: recarga de tarjetas y selector de carpeta. */
export interface SettingsVaultHost {
  /** Recarga la bóveda activa y avisa «Tarjetas actualizadas». */
  refreshCards(): void;
  /** Abre el selector de bóvedas (SAF en Android). */
  pickVault(): void;
}

/** Mantenimiento del progreso: historial, detección y regeneración. */
export interface SettingsMaintenanceHost {
  clearReviewLog(): void;
  detectProgressCorruption(): void;
  repairProgressCorruption(): void;
}

export interface SettingsUpdaterHost {
  checkForUpdates(): void;
  installAvailableUpdate(): void;
}

export interface SettingsEditorHost {
  /** Raíz de la app: la hoja puede estar montada como sección. */
  root: HTMLElement;
  appearance: SettingsAppearanceHost;
  language: SettingsLanguageHost;
  vault: SettingsVaultHost;
  maintenance: SettingsMaintenanceHost;
  updater: SettingsUpdaterHost;
  openSettings(): void;
  closeSettings(): void;
  closeSidebar(): void;
  reloadApp(): void;
  showToast(message: string): void;
}

/**
 * Despachador de las acciones de la hoja de Ajustes. Reproduce el orden de las
 * comprobaciones del antiguo `bindEvents` de `review-app.ts`.
 */
export class SettingsEditorController {
  constructor(private readonly host: SettingsEditorHost) {}

  /**
   * Atiende una acción de la hoja. Devuelve `true` cuando la acción es suya
   * (aunque falte un dato y no llegue a hacer nada), para que `bindEvents` no
   * siga con el resto del despacho.
   */
  handleSettingsAction(action: string | undefined, target: HTMLElement): boolean {
    const { host } = this;
    if (action === "refresh") {
      host.closeSettings();
      host.vault.refreshCards();
    } else if (action === "vault") {
      host.closeSettings();
      host.vault.pickVault();
    } else if (action === "settings") {
      // Alterna: si la hoja ya está montada como sección, la cierra.
      if (host.root.querySelector("[data-section-view-body] .mobile-settings-editor")) {
        host.closeSettings();
      } else {
        host.openSettings();
      }
    } else if (action === "close-settings") {
      host.closeSettings();
    } else if (action === "clear-review-log") {
      host.maintenance.clearReviewLog();
    } else if (action === "detect-progress") {
      host.maintenance.detectProgressCorruption();
    } else if (action === "repair-progress") {
      host.maintenance.repairProgressCorruption();
    } else if (action === "set-theme") {
      const option = target.dataset.themeOption;
      if (option === "light" || option === "dark") {
        host.appearance.applyTheme(option);
        host.showToast(option === "light" ? "Tema claro activado" : "Tema oscuro activado");
      }
    } else if (action === "theme-prev" || action === "theme-next") {
      host.appearance.cycleOption("[data-theme-option]", action === "theme-next" ? 1 : -1);
    } else if (action === "reload-app") {
      host.closeSettings();
      host.closeSidebar();
      host.reloadApp();
    } else if (action === "check-updates") {
      host.updater.checkForUpdates();
    } else if (action === "install-update") {
      host.updater.installAvailableUpdate();
    } else if (action === "set-lang") {
      const lang = target.dataset.lang;
      if (lang === "auto" || lang === "es" || lang === "en" || lang === "zh" || lang === "ko" || lang === "hi") {
        host.language.setPreference(lang as LanguagePreference);
        host.language.updateButtons();
      }
    } else if (action === "accent-prev" || action === "accent-next") {
      host.appearance.cycleOption("[data-accent-option]", action === "accent-next" ? 1 : -1);
    } else if (action === "set-accent") {
      const accent = target.dataset.accentOption;
      if (isAccentColor(accent)) {
        host.appearance.applyAccent(accent);
        const label = ACCENT_COLORS.find((option) => option.id === accent)?.label || accent;
        host.showToast(`Color de acento: ${label}`);
      }
    } else {
      return false;
    }
    return true;
  }
}
