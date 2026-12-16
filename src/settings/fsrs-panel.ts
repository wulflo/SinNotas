/**
 * Subsección «FSRS 7» de Ajustes → Flashcards: retención, intervalo máximo,
 * pasos, límites diarios, umbral de sanguijuela, pesos y simulación de carga,
 * más el recálculo de propiedades de las tarjetas.
 *
 * Se extrajo de `desktop.ts` con un `Host` para el mazo activo, la bóveda y el
 * gestor de flashcards.
 */
import { translate } from "../i18n";
import type { FSRSParameters } from "../editor/fsrs";
import { defaultFSRSParams } from "../editor/fsrs";
import {
  formatLearningSteps,
  normalizeFSRSParameters,
  parseFSRSWeights,
  parseLearningSteps,
  parseMaximumInterval,
  saveFSRSParameters,
} from "../editor/fsrs-settings";
import { simulateReviewLoad } from "../editor/load-simulator";
import {
  deckLeechAction,
  deckLeechThreshold,
  normalizeLeechAction,
  normalizeLeechThreshold,
  writeLeechAction,
  writeLeechThreshold,
} from "../editor/leech";
import {
  deckFSRSSettings,
  findFlashcardDeck,
  updateFlashcardDeck,
  type FlashcardDeck,
  type FlashcardDeckFile,
} from "../store/flashcard-decks";
import { deckDailyLimits, normalizeDailyLimits, writeDailyLimits } from "../store/flashcard-limits";
import type { FlashcardsManager, FlashcardReviewOrder } from "../views/flashcards-manager";
import {
  runFlashcardMaintenance,
  type FlashcardMaintenanceAction,
} from "../views/flashcard-maintenance";
import type { PageData } from "../types";
import { syncCustomSelect } from "../views/custom-select";

export interface FsrsPanelHost {
  getDeckFile(): FlashcardDeckFile;
  setDeckFile(file: FlashcardDeckFile): void;
  /** Persiste los mazos y devuelve si se guardaron. */
  persistDeckFile(): Promise<boolean>;
  getActiveDeckId(): string | null;
  getDefaultSettings(): FSRSParameters;
  setDefaultSettings(parameters: FSRSParameters): void;
  getManager(): FlashcardsManager;
  getPages(): PageData[];
  getCurrentPage(): PageData;
  setCurrentPage(page: PageData): void;
  isFlashcardsView(): boolean;
  renderEditor(): void;
  renderSidebar(): void;
  startFlashcardsSession(): void;
  updateFlashcardUI(): void;
  clearDueRecheck(): void;
  purgeCards(ids: string[]): void;
  pageDeckFSRSSettings(page: PageData): FSRSParameters | undefined;
  getReviewOrder(): FlashcardReviewOrder;
  savePage(page: PageData): Promise<void>;
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  showToast(message: string): void;
}

let host: FsrsPanelHost | null = null;

function getHost(): FsrsPanelHost {
  if (!host) throw new Error("fsrs-panel: falta configureFsrsPanel()");
  return host;
}

let flashcardFSRSRetention: HTMLInputElement;
let flashcardFSRSRetentionValue: HTMLOutputElement;
let btnSimulateLoad: HTMLButtonElement | null;
let loadSimulationResult: HTMLElement | null;
let flashcardFSRSMaximumInterval: HTMLInputElement;
let flashcardFSRSLearningSteps: HTMLInputElement;
let flashcardFSRSRelearningSteps: HTMLInputElement;
let flashcardLimitNew: HTMLInputElement;
let flashcardLimitReviews: HTMLInputElement;
let flashcardLeechThreshold: HTMLInputElement;
let flashcardLeechActionSelect: HTMLSelectElement;
let flashcardFSRSWeights: HTMLTextAreaElement;
let flashcardFSRSStatus: HTMLElement;
let flashcardFSRSDeckSelect: HTMLSelectElement;
let flashcardFSRSScopeHelp: HTMLElement | null;
let btnFlashcardFSRSSave: HTMLButtonElement;
let btnFlashcardFSRSDefaults: HTMLButtonElement;
let flashcardRecalcActionSelect: HTMLSelectElement;
let flashcardRecalcAnchorRow: HTMLElement;
let flashcardRecalcAnchorSelect: HTMLSelectElement;
let flashcardRecalcHelp: HTMLElement;
let flashcardRecalcStatus: HTMLElement;
let btnFlashcardRecalc: HTMLButtonElement;

export function configureFsrsPanel(next: FsrsPanelHost): void {
  host = next;
  flashcardFSRSRetention = document.getElementById("flashcard-fsrs-retention") as HTMLInputElement;
  flashcardFSRSRetentionValue = document.getElementById("flashcard-fsrs-retention-value") as HTMLOutputElement;
  btnSimulateLoad = document.getElementById("btn-simulate-load") as HTMLButtonElement | null;
  loadSimulationResult = document.getElementById("load-simulation-result") as HTMLElement | null;
  flashcardFSRSMaximumInterval = document.getElementById("flashcard-fsrs-maximum-interval") as HTMLInputElement;
  flashcardFSRSLearningSteps = document.getElementById("flashcard-fsrs-learning-steps") as HTMLInputElement;
  flashcardFSRSRelearningSteps = document.getElementById("flashcard-fsrs-relearning-steps") as HTMLInputElement;
  flashcardLimitNew = document.getElementById("flashcard-limit-new") as HTMLInputElement;
  flashcardLimitReviews = document.getElementById("flashcard-limit-reviews") as HTMLInputElement;
  flashcardLeechThreshold = document.getElementById("flashcard-leech-threshold") as HTMLInputElement;
  flashcardLeechActionSelect = document.getElementById("flashcard-leech-action") as HTMLSelectElement;
  flashcardFSRSWeights = document.getElementById("flashcard-fsrs-weights") as HTMLTextAreaElement;
  flashcardFSRSStatus = document.getElementById("flashcard-fsrs-status") as HTMLElement;
  flashcardFSRSDeckSelect = document.getElementById("flashcard-fsrs-deck-select") as HTMLSelectElement;
  flashcardFSRSScopeHelp = document.getElementById("flashcard-fsrs-scope-help") as HTMLElement | null;
  btnFlashcardFSRSSave = document.getElementById("btn-flashcard-fsrs-save") as HTMLButtonElement;
  btnFlashcardFSRSDefaults = document.getElementById("btn-flashcard-fsrs-defaults") as HTMLButtonElement;
  flashcardRecalcActionSelect = document.getElementById("flashcard-recalc-action") as HTMLSelectElement;
  flashcardRecalcAnchorRow = document.getElementById("flashcard-recalc-anchor-row") as HTMLElement;
  flashcardRecalcAnchorSelect = document.getElementById("flashcard-recalc-anchor") as HTMLSelectElement;
  flashcardRecalcHelp = document.getElementById("flashcard-recalc-help") as HTMLElement;
  flashcardRecalcStatus = document.getElementById("flashcard-recalc-status") as HTMLElement;
  btnFlashcardRecalc = document.getElementById("btn-flashcard-recalc") as HTMLButtonElement;

  flashcardFSRSRetention.addEventListener("input", () => {
    flashcardFSRSRetentionValue.value = `${Math.round(flashcardFSRSRetention.valueAsNumber * 100)}%`;
  });
  btnSimulateLoad?.addEventListener("click", () => {
    if (!loadSimulationResult) return;
    const manager = getHost().getManager();
    const cards = manager.getAllCardsCount();
    const capacity = flashcardLimitReviews.valueAsNumber;
    const result = simulateReviewLoad({
      cards,
      capacityPerDay: Number.isFinite(capacity) && capacity > 0 ? capacity : cards,
      desiredRetention: flashcardFSRSRetention.valueAsNumber,
      horizonDays: 365,
    });
    loadSimulationResult.textContent = `${translate("Repasos estimados al año")}: ${result.totalReviews} · ${translate("Pico de pendientes")}: ${result.peakBacklog} · ${translate("Días por encima del límite")}: ${result.daysOverCapacity}`;
  });

  flashcardFSRSDeckSelect.addEventListener("change", () => {
    renderFSRSSettings();
    syncCustomSelect(flashcardFSRSDeckSelect);
  });
  btnFlashcardFSRSSave.addEventListener("click", () => {
    void saveFSRSSettings();
  });
  btnFlashcardFSRSDefaults.addEventListener("click", () => {
    renderFSRSSettings();
    flashcardFSRSRetention.value = String(defaultFSRSParams.requestRetention);
    flashcardFSRSMaximumInterval.value = String(defaultFSRSParams.maximumInterval);
    flashcardFSRSLearningSteps.value = formatLearningSteps(defaultFSRSParams.learningSteps);
    flashcardFSRSRelearningSteps.value = formatLearningSteps(defaultFSRSParams.relearningSteps);
    flashcardFSRSWeights.value = defaultFSRSParams.w.join(", ");
    void saveFSRSSettings(true);
  });
  renderFSRSSettings();

  flashcardRecalcActionSelect.addEventListener("change", () => {
    flashcardRecalcStatus.textContent = "";
    renderFlashcardRecalcControls();
  });
  renderFlashcardRecalcControls();
  btnFlashcardRecalc.addEventListener("click", () => {
    void runRecalc();
  });
}

/** Mazo cuyos ajustes se muestran en el panel FSRS (el activo por defecto). */
function selectedFSRSSettingsDeck(): FlashcardDeck | null {
  return findFlashcardDeck(getHost().getDeckFile(), flashcardFSRSDeckSelect.value);
}

/** Rellena el selector de mazo del panel FSRS con los mazos existentes. */
export function renderFSRSDeckSelect(): void {
  const decks = [...getHost().getDeckFile().decks].sort(
    (left, right) => left.name.localeCompare(right.name, "es", { sensitivity: "base" })
  );
  flashcardFSRSDeckSelect.replaceChildren();
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "Todas las notas (mazo Todos)";
  flashcardFSRSDeckSelect.appendChild(none);
  for (const deck of decks) {
    const option = document.createElement("option");
    option.value = deck.id;
    option.textContent = deck.name;
    flashcardFSRSDeckSelect.appendChild(option);
  }
  flashcardFSRSDeckSelect.value = getHost().getActiveDeckId() ?? "";
  syncCustomSelect(flashcardFSRSDeckSelect);
}

export function renderFSRSSettings(): void {
  const h = getHost();
  renderFSRSDeckSelect();
  const selectedDeck = selectedFSRSSettingsDeck();
  const parameters = selectedDeck
    ? deckFSRSSettings(selectedDeck)
    : h.getDefaultSettings();
  flashcardFSRSRetention.value = String(parameters.requestRetention);
  flashcardFSRSRetentionValue.value = `${Math.round(parameters.requestRetention * 100)}%`;
  flashcardFSRSMaximumInterval.value = String(parameters.maximumInterval);
  flashcardFSRSLearningSteps.value = formatLearningSteps(parameters.learningSteps);
  flashcardFSRSRelearningSteps.value = formatLearningSteps(parameters.relearningSteps);
  flashcardFSRSWeights.value = parameters.w.join(", ");
  const limits = deckDailyLimits(selectedDeck);
  flashcardLimitNew.value = String(limits.newPerDay);
  flashcardLimitReviews.value = String(limits.reviewsPerDay);
  flashcardLeechThreshold.value = String(deckLeechThreshold(selectedDeck));
  flashcardLeechActionSelect.value = deckLeechAction(selectedDeck);
  flashcardFSRSStatus.textContent = parameters.legacyWeights
    ? translate("Se conservaron los 17 pesos FSRS 4.5; FSRS 7 usa los valores predeterminados.")
    : "";
  if (flashcardFSRSScopeHelp) {
    flashcardFSRSScopeHelp.textContent = selectedDeck
      ? translate("Estás editando los ajustes del mazo «") + selectedDeck.name + translate("».")
      : translate(
          "Estás editando los ajustes globales: se aplican a las notas que no pertenecen a ningún mazo y a las sesiones con el mazo «Todos» activo."
        );
  }
}

async function saveFSRSSettings(useDefaults = false): Promise<void> {
  const h = getHost();
  const selectedDeckId = flashcardFSRSDeckSelect.value;
  const selectedDeck = selectedFSRSSettingsDeck();
  const current = selectedDeck
    ? deckFSRSSettings(selectedDeck)
    : h.getDefaultSettings();
  const learningSteps = useDefaults
    ? [...defaultFSRSParams.learningSteps]
    : parseLearningSteps(flashcardFSRSLearningSteps.value);
  const relearningSteps = useDefaults
    ? [...defaultFSRSParams.relearningSteps]
    : parseLearningSteps(flashcardFSRSRelearningSteps.value);
  const maximumInterval = useDefaults
    ? defaultFSRSParams.maximumInterval
    : parseMaximumInterval(flashcardFSRSMaximumInterval.value);
  const weights = useDefaults
    ? [...defaultFSRSParams.w]
    : parseFSRSWeights(flashcardFSRSWeights.value);
  if (!learningSteps || !relearningSteps || maximumInterval === null || !weights) {
    flashcardFSRSStatus.textContent = translate("Revisa los pasos y los 34 parámetros numéricos de FSRS.");
    return;
  }

  try {
    const parameters = normalizeFSRSParameters({
      ...current,
      w: weights,
      legacyWeights: undefined,
      requestRetention: useDefaults ? defaultFSRSParams.requestRetention : flashcardFSRSRetention.valueAsNumber,
      maximumInterval,
      learningSteps: useDefaults ? [...defaultFSRSParams.learningSteps] : learningSteps,
      relearningSteps: useDefaults ? [...defaultFSRSParams.relearningSteps] : relearningSteps,
    });
    const limits = normalizeDailyLimits({
      newPerDay: flashcardLimitNew.valueAsNumber,
      reviewsPerDay: flashcardLimitReviews.valueAsNumber,
    });
    const leechThreshold = normalizeLeechThreshold(flashcardLeechThreshold.valueAsNumber);
    const leechAction = normalizeLeechAction(flashcardLeechActionSelect.value);
    const manager = h.getManager();
    let saved = false;
    if (selectedDeckId) {
      // Los ajustes de recálculo son propios de cada mazo.
      h.setDeckFile(updateFlashcardDeck(h.getDeckFile(), selectedDeckId, {
        fsrs: parameters,
        limits,
        leechThreshold,
        leechAction,
      }));
      saved = await h.persistDeckFile();
      if (selectedDeckId === h.getActiveDeckId()) {
        manager.setFSRSParameters(parameters);
        manager.setDailyLimits(limits);
      }
    } else {
      // Sin mazo activo se repasan todas las notas; conservamos la configuración
      // en la clave global legada para aplicaciones sin mazo.
      h.setDefaultSettings(parameters);
      saveFSRSParameters(localStorage, parameters);
      writeDailyLimits(limits);
      writeLeechThreshold(leechThreshold);
      writeLeechAction(leechAction);
      manager.setFSRSParameters(parameters);
      manager.setDailyLimits(limits);
    }
    renderFSRSSettings();
    flashcardFSRSStatus.textContent = saved
      ? translate("Configuración FSRS guardada.")
      : translate("No se pudieron guardar los mazos.");
    if (h.isFlashcardsView()) h.updateFlashcardUI();
  } catch (error) {
    console.error("No se pudo guardar la configuración FSRS:", error);
    flashcardFSRSStatus.textContent = translate("No se pudo guardar la configuración FSRS.");
  }
}

export function renderFlashcardRecalcControls(): void {
  const reset = flashcardRecalcActionSelect.value === "reset";
  const reschedule = flashcardRecalcActionSelect.value === "reschedule";
  const convert = flashcardRecalcActionSelect.value === "convert";
  // El ancla solo tiene sentido al reprogramar; en el resto de acciones el
  // vencimiento se deriva de los datos almacenados.
  flashcardRecalcAnchorRow.hidden = !reschedule;
  flashcardRecalcHelp.textContent = translate(
    reset
      ? "Elimina las propiedades de programación FSRS y convierte todas las tarjetas en nuevas. Esta acción no se puede deshacer."
      : convert
        ? "Convierte las tarjetas con datos de FSRS-4.5 al formato FSRS-7: añade el rastro rápido (0.8 × estabilidad), normaliza el estado y recalcula los repasos. No modifica las tarjetas que ya son FSRS-7."
        : reschedule
          ? "Recalcula el intervalo y el vencimiento de las tarjetas en repaso usando la estabilidad de cada una y la retención configurada en su mazo."
          : "Recalcula la fecha de vencimiento usando la última revisión y el intervalo programado."
  );
  btnFlashcardRecalc.textContent = translate(
    reset
      ? "Restablecer propiedades"
      : convert
        ? "Convertir tarjetas"
        : reschedule
          ? "Reprogramar tarjetas"
          : "Recalcular fechas"
  );
}

async function runRecalc(): Promise<void> {
  const h = getHost();
  const action = flashcardRecalcActionSelect.value;
  if (action === "reset") {
    const confirmed = await h.confirmAction(
      "Se eliminará la programación FSRS de todas las tarjetas y volverán a contar como nuevas. El historial de repasos y las estadísticas se conservan. ¿Continuar?",
      "Restablecer propiedades"
    );
    if (!confirmed) return;
  } else if (action === "reschedule") {
    const confirmed = await h.confirmAction(
      "Se recalcularán intervalos y vencimientos de las tarjetas en repaso según la retención FSRS actual. ¿Continuar?",
      "Reprogramar tarjetas"
    );
    if (!confirmed) return;
  } else if (action === "convert") {
    const confirmed = await h.confirmAction(
      "Se convertirán las tarjetas con datos de FSRS-4.5 al formato FSRS-7. Se conservan estabilidad, dificultad, repasos, lapsos y pasos de aprendizaje; el rastro rápido se aproxima como 0.8 × estabilidad. Las tarjetas que ya son FSRS-7 no se modifican. ¿Continuar?",
      "Convertir tarjetas"
    );
    if (!confirmed) return;
  }

  flashcardRecalcStatus.textContent = "";
  flashcardRecalcActionSelect.disabled = true;
  flashcardRecalcAnchorSelect.disabled = true;
  btnFlashcardRecalc.disabled = true;
  btnFlashcardRecalc.textContent = translate("Procesando...");

  try {
    const anchor: "today" | "last-reviewed" =
      flashcardRecalcAnchorSelect.value === "last-reviewed" ? "last-reviewed" : "today";
    const manager = h.getManager();
    const result = await runFlashcardMaintenance({
      action: action as FlashcardMaintenanceAction,
      parameters: manager.getFSRSParameters(),
      resolveDeckParameters: h.pageDeckFSRSSettings,
      pages: h.getPages(),
      manager,
      anchor,
      now: new Date(),
      // propagateError: el informe debe contar solo páginas realmente escritas.
      savePage: (page) => h.savePage(page),
      // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
      purgeCards: (ids) => h.purgeCards(ids),
      onProgress: (progress) => {
        flashcardRecalcStatus.textContent = `${translate("Procesando...")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`;
      },
    });

    if (result.cancelled) {
      const message = translate("Recálculo cancelado.");
      flashcardRecalcStatus.textContent = message;
      h.showToast(message);
      return;
    }

    if (result.updatedCards > 0) {
      // Vuelve a escanear para que la cola y el explorador reflejen las
      // propiedades recién escritas, y repinta la vista actual.
      h.clearDueRecheck();
      manager.scanVault(h.getPages(), h.getReviewOrder());
      h.setCurrentPage(h.getPages().find((page) => page.title === h.getCurrentPage().title) || h.getCurrentPage());
      h.renderEditor();
      h.renderSidebar();
      if (h.isFlashcardsView()) h.startFlashcardsSession();
    }

    let message =
      result.updatedCards > 0
        ? `${translate("Tarjetas actualizadas:")} ${result.updatedCards} · ${result.processed} ${translate("examinadas")}`
        : `${translate("Se examinaron")} ${result.processed} ${translate("tarjetas, pero ninguna necesitaba cambios.")}`;
    if (result.pastDueCards > 0) {
      message += ` ${translate("Aviso: algunas tarjetas quedan vencidas con el ancla actual. Usa «Desde hoy» para reprogramarlas desde ahora.").replace("{count}", String(result.pastDueCards))}`;
    }
    flashcardRecalcStatus.textContent = message;
    h.showToast(message);
  } catch (error) {
    console.error("No se pudieron recalcular las propiedades de las Flashcards:", error);
    const message = translate("No se pudieron actualizar las propiedades de las tarjetas.");
    flashcardRecalcStatus.textContent = message;
    h.showToast(message);
  } finally {
    flashcardRecalcActionSelect.disabled = false;
    flashcardRecalcAnchorSelect.disabled = false;
    btnFlashcardRecalc.disabled = false;
    renderFlashcardRecalcControls();
  }
}
