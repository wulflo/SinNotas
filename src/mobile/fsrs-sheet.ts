/**
 * Hoja FSRS de Mobile: selector de mazo, campos de parámetros y controles de
 * recálculo (`FsrsSheet`), más su orquestación (`FsrsSettingsController`):
 * abrir/cerrar la sección, guardar ajustes por mazo o globales y resolver los
 * ajustes FSRS de una nota. Extraída de `review-app.ts`.
 */
import { defaultFSRSParams, type FSRSParameters } from "../editor/fsrs";
import {
  buildFSRSParametersFromForm,
  formatLearningSteps,
  saveFSRSParameters,
} from "../editor/fsrs-settings";
import { translate } from "../i18n";
import { deckDailyLimits } from "../store/flashcard-limits";
import {
  deckFSRSSettings,
  deckFSRSSettingsForPage,
  findFlashcardDeck,
  updateFlashcardDeck,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import type { FlashcardDeckRepository } from "../store/flashcard-deck-storage";
import type { VaultStore } from "../store/vault";
import type { PageData } from "../types";
import { syncCustomSelect } from "../views/custom-select";
import type { FlashcardsManager } from "../views/flashcards-manager";

export interface FsrsSheetElements {
  deckSelect: HTMLSelectElement;
  retention: HTMLInputElement;
  retentionValue: HTMLOutputElement;
  maximumInterval: HTMLInputElement;
  learningSteps: HTMLInputElement;
  relearningSteps: HTMLInputElement;
  weights: HTMLTextAreaElement;
  status: HTMLElement;
  anchorField: HTMLElement;
  recalcAction: HTMLSelectElement;
}

export interface FsrsSheetHost {
  getDecks(): FlashcardDeck[];
  getActiveDeckId(): string | null;
  getGlobalSettings(): FSRSParameters;
  getSelectedDeck(): FlashcardDeck | null;
  /** Guarda la configuración; con `useDefaults` parte de los valores por defecto. */
  save(useDefaults?: boolean): void;
}

export class FsrsSheet {
  constructor(
    private readonly elements: FsrsSheetElements,
    private readonly host: FsrsSheetHost
  ) {}

  /** Rellena el selector de mazos y los campos. */
  render(): void {
    this.renderDeckSelect();
    this.refreshFields();
  }

  private renderDeckSelect(): void {
    const select = this.elements.deckSelect;
    const decks = [...this.host.getDecks()].sort((left, right) =>
      left.name.localeCompare(right.name, "es", { sensitivity: "base" })
    );
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "Todas las notas (mazo Todos)";
    select.appendChild(none);
    for (const deck of decks) {
      const option = document.createElement("option");
      option.value = deck.id;
      option.textContent = deck.name;
      select.appendChild(option);
    }
    select.value = this.host.getActiveDeckId() ?? "";
    syncCustomSelect(select);
  }

  refreshFields(): void {
    const selected = this.host.getSelectedDeck();
    const parameters = selected ? deckFSRSSettings(selected) : this.host.getGlobalSettings();
    const { elements } = this;
    elements.retention.value = String(parameters.requestRetention);
    elements.retentionValue.value = `${Math.round(parameters.requestRetention * 100)}%`;
    elements.maximumInterval.value = String(parameters.maximumInterval);
    elements.learningSteps.value = formatLearningSteps(parameters.learningSteps);
    elements.relearningSteps.value = formatLearningSteps(parameters.relearningSteps);
    elements.weights.value = parameters.w.join(", ");
    elements.status.textContent = parameters.legacyWeights
      ? translate("Se conservaron los 17 pesos FSRS 4.5; FSRS 7 usa los valores predeterminados.")
      : "";
  }

  /** El ancla solo se muestra al reprogramar; el resto no la usa. */
  updateRecalcControls(): void {
    this.elements.anchorField.hidden = this.elements.recalcAction.value !== "reschedule";
  }

  /** Vuelve a los parámetros por defecto y los guarda. */
  restoreDefaults(): void {
    const { elements } = this;
    elements.retention.value = String(defaultFSRSParams.requestRetention);
    elements.retentionValue.value = `${Math.round(defaultFSRSParams.requestRetention * 100)}%`;
    elements.maximumInterval.value = String(defaultFSRSParams.maximumInterval);
    elements.learningSteps.value = formatLearningSteps(defaultFSRSParams.learningSteps);
    elements.relearningSteps.value = formatLearningSteps(defaultFSRSParams.relearningSteps);
    elements.weights.value = defaultFSRSParams.w.join(", ");
    this.host.save(true);
  }
}

/** Refs de la hoja completa: formulario y controles de recálculo. */
export interface FsrsSettingsRefs extends FsrsSheetElements {
  /** Scrim `[data-fsrs-sheet]`. */
  sheet: HTMLElement;
  anchor: HTMLSelectElement;
  recalcStatus: HTMLElement;
  recalcButton: HTMLButtonElement;
}

/**
 * Host del controlador: la app aporta los refs de la hoja, el archivo de mazos,
 * el repositorio, la bóveda, el motor del repaso y las operaciones de refresco.
 */
export interface FsrsSettingsHost {
  refs: FsrsSettingsRefs;
  vault: Pick<VaultStore, "getActiveRootPath">;
  deckRepository: FlashcardDeckRepository;
  manager: Pick<FlashcardsManager, "setFSRSParameters" | "setDailyLimits">;
  getDeckFile(): FlashcardDeckFile;
  setDeckFile(file: FlashcardDeckFile): void;
  getActiveDeckId(): string | null;
  /** Mazo activo completo (para sus límites diarios). */
  getActiveDeck(): FlashcardDeck | null;
  getGlobalSettings(): FSRSParameters;
  setGlobalSettings(parameters: FSRSParameters): void;
  isBusy(): boolean;
  translate(text: string): string;
  toast(message: string): void;
  /** Monta la hoja como sección de la sidebar. */
  mountSheet(sheet: HTMLElement, label: string, name: string): void;
  /** Devuelve la hoja a su scrim y cierra la sección. */
  unmountSheet(sheet: HTMLElement): void;
  /** Repinta la cola de repaso tras guardar. */
  render(): void;
}

/**
 * Orquestación de la hoja FSRS de Mobile: abrir/cerrar la sección, guardar los
 * ajustes del mazo elegido (o los globales del mazo «Todos») y resolver los
 * ajustes FSRS de una nota para el recálculo masivo.
 */
export class FsrsSettingsController {
  private readonly sheet: FsrsSheet;

  constructor(private readonly host: FsrsSettingsHost) {
    this.sheet = new FsrsSheet(host.refs, {
      getDecks: () => this.host.getDeckFile().decks,
      getActiveDeckId: () => this.host.getActiveDeckId(),
      getGlobalSettings: () => this.host.getGlobalSettings(),
      getSelectedDeck: () => this.selectedDeck(),
      save: (useDefaults) => void this.save(useDefaults),
    });
  }

  /** Mazo cuyos ajustes se editan en la hoja FSRS. */
  private selectedDeck(): FlashcardDeck | null {
    const id = this.host.refs.deckSelect.value;
    return id ? findFlashcardDeck(this.host.getDeckFile(), id) : null;
  }

  open(): void {
    if (this.host.isBusy()) return;
    this.host.refs.status.textContent = "";
    this.sheet.render();
    this.host.refs.recalcStatus.textContent = "";
    this.sheet.updateRecalcControls();
    this.host.mountSheet(this.host.refs.sheet, this.host.translate("Retención"), "retention");
    window.setTimeout(() => this.host.refs.retention.focus(), 30);
  }

  close(): void {
    this.host.unmountSheet(this.host.refs.sheet);
  }

  /** Guarda los ajustes del mazo elegido o los globales; `useDefaults` restaura. */
  async save(useDefaults = false): Promise<void> {
    const selectedDeck = this.selectedDeck();
    const current = selectedDeck
      ? deckFSRSSettings(selectedDeck)
      : this.host.getGlobalSettings();
    const { refs } = this.host;
    const parameters = buildFSRSParametersFromForm(current, {
      retention: refs.retention.valueAsNumber,
      maximumInterval: refs.maximumInterval.value,
      learningSteps: refs.learningSteps.value,
      relearningSteps: refs.relearningSteps.value,
      weights: refs.weights.value,
      useDefaults,
    });
    if (!parameters) {
      refs.status.textContent = this.host.translate(
        "Revisa los pasos y los 34 parámetros numéricos de FSRS."
      );
      return;
    }

    try {
      if (selectedDeck) {
        // Los ajustes de recálculo son propios de cada mazo.
        this.host.setDeckFile(
          updateFlashcardDeck(this.host.getDeckFile(), selectedDeck.id, {
            fsrs: parameters,
          })
        );
        this.host.setDeckFile(
          await this.host.deckRepository.save(
            this.host.vault.getActiveRootPath(),
            this.host.getDeckFile()
          )
        );
        if (selectedDeck.id === this.host.getActiveDeckId()) {
          this.host.manager.setFSRSParameters(parameters);
          const savedDeck = this.host.getActiveDeck();
          if (savedDeck) this.host.manager.setDailyLimits(deckDailyLimits(savedDeck));
        }
      } else {
        // Sin mazo activo: se repasan todas las notas con los ajustes globales,
        // persistidos para que sobrevivan al reinicio de la app.
        this.host.setGlobalSettings(parameters);
        saveFSRSParameters(localStorage, parameters);
        this.host.manager.setFSRSParameters(parameters);
      }
      this.sheet.render();
      refs.status.textContent = this.host.translate("Configuración FSRS guardada.");
      this.host.render();
    } catch (error) {
      console.error("No se pudo guardar la configuración FSRS:", error);
      refs.status.textContent = this.host.translate("No se pudo guardar la configuración FSRS.");
    }
  }

  /** Ajustes FSRS de la nota: los del mazo que la contiene (si existe). */
  pageDeckSettings(page: PageData): FSRSParameters | undefined {
    return deckFSRSSettingsForPage(this.host.getDeckFile().decks, page.title);
  }

  refreshFields(): void {
    this.sheet.refreshFields();
  }

  updateRecalcControls(): void {
    this.sheet.updateRecalcControls();
  }

  restoreDefaults(): void {
    this.sheet.restoreDefaults();
  }
}
