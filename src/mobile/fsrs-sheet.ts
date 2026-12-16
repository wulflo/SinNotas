/**
 * Hoja FSRS de Mobile: selector de mazo, campos de parámetros y controles de
 * recálculo. Extraída de `review-app.ts`; el guardado sigue en la app.
 */
import { defaultFSRSParams, type FSRSParameters } from "../editor/fsrs";
import { formatLearningSteps } from "../editor/fsrs-settings";
import { translate } from "../i18n";
import type { FlashcardDeck } from "../store/flashcard-decks";
import { deckFSRSSettings } from "../store/flashcard-decks";
import { syncCustomSelect } from "../views/custom-select";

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
