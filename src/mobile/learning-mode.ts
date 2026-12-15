import { translate } from "../i18n";

/**
 * Modo aprendizaje de Mobile: preferencia por dispositivo. En este modo los
 * repasos no modifican FSRS.
 */
export const LEARNING_MODE_STORAGE_KEY = "sinnotas-learning-mode";

export interface LearningModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Activo solo si se guardó exactamente «true»; almacenamiento bloqueado = off. */
export function readLearningMode(storage: LearningModeStorage): boolean {
  try {
    return storage.getItem(LEARNING_MODE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeLearningMode(storage: LearningModeStorage, active: boolean): void {
  try {
    storage.setItem(LEARNING_MODE_STORAGE_KEY, String(active));
  } catch {
    // El cambio de modo sigue funcionando aunque no se pueda persistir.
  }
}

export interface LearningSwitchElements {
  toggle: HTMLElement;
  root: HTMLElement;
}

/** Refleja el modo aprendizaje en el interruptor y en la raíz de la app. */
export function renderLearningSwitch(
  elements: LearningSwitchElements,
  active: boolean
): void {
  const label = translate("Aprendizaje");
  const detail = translate("Repasa sin guardar el progreso FSRS");
  elements.toggle.setAttribute("aria-checked", String(active));
  elements.toggle.setAttribute("aria-label", label);
  elements.toggle.classList.toggle("is-active", active);
  const strong = elements.toggle.querySelector("strong");
  const small = elements.toggle.querySelector("small");
  if (strong) strong.textContent = label;
  if (small) small.textContent = detail;
  elements.root.classList.toggle("is-learning-mode", active);
}
