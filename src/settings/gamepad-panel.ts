/**
 * Sección «Gamepad» de Ajustes → Flashcards: perfil de mando, mapeo de
 * botones, sondeo y acciones durante el repaso.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la vista de Flashcards y las
 * acciones de repaso que dispara cada botón.
 */
import { translate } from "../i18n";
import {
  CONTROLLER_TYPE_OPTIONS,
  GamepadListener,
  buttonLabelsFor,
  conflictingGamepadBindings,
  firstConnectedGamepad,
  legacyGamepadBinding,
  parseGamepadProfile,
  serializeGamepadProfile,
  type ControllerType,
  type GamepadActionId,
  type GamepadProfile,
} from "../gamepad";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";

export interface GamepadPanelHost {
  /** true cuando la vista activa es Flashcards. */
  isFlashcardsView(): boolean;
  /** true cuando el explorador de tarjetas está abierto. */
  isExplorerActive(): boolean;
  isAnswerRevealed(): boolean;
  revealAnswer(): void;
  toggleFocusMode(): void;
  undoReview(): void;
  redoReview(): void;
  applyRating(rating: 1 | 2 | 3 | 4): void;
  findScrollableAncestor(root: HTMLElement | null): HTMLElement | null;
}

let host: GamepadPanelHost | null = null;

function getHost(): GamepadPanelHost {
  if (!host) throw new Error("gamepad-panel: falta configureGamepadPanel()");
  return host;
}

let gamepadEnabledCheckbox: HTMLInputElement;
let gamepadStatusIndicator: HTMLElement;
let gamepadControllerTypeSelect: HTMLSelectElement;
let btnGamepadDetect: HTMLButtonElement;
let gamepadBtnAgain: HTMLSelectElement;
let gamepadBtnHard: HTMLSelectElement;
let gamepadBtnGood: HTMLSelectElement;
let gamepadBtnEasy: HTMLSelectElement;
let gamepadBtnShowAnswer: HTMLSelectElement;
let gamepadBtnFocusMode: HTMLSelectElement;
let gamepadBtnUndoReview: HTMLSelectElement;
let gamepadBtnRedoReview: HTMLSelectElement;
let gamepadMappingSelects: HTMLSelectElement[] = [];
let gamepadListener: GamepadListener | null = null;

const gamepadMappingActionKeys = [
  "sinnotas-gamepad-btn-again",
  "sinnotas-gamepad-btn-hard",
  "sinnotas-gamepad-btn-good",
  "sinnotas-gamepad-btn-easy",
  "sinnotas-gamepad-btn-show-answer",
  "sinnotas-gamepad-btn-focus-mode",
  "sinnotas-gamepad-btn-undo-review",
  "sinnotas-gamepad-btn-redo-review",
] as const;

/** Mismo orden que los selects y que `gamepadMappingActionKeys`. */
const gamepadProfileActions: readonly GamepadActionId[] = [
  "again", "hard", "good", "easy", "showAnswer", "focusMode", "undo", "redo",
];
const GAMEPAD_PROFILE_KEY = "sinnotas-gamepad-profile-v1";

/** Perfil versionado y validado, con migración única de las claves antiguas. */
function loadGamepadProfile(): GamepadProfile {
  let profile = parseGamepadProfile(localStorage.getItem(GAMEPAD_PROFILE_KEY));
  if (!localStorage.getItem(GAMEPAD_PROFILE_KEY)) {
    const storedType = localStorage.getItem("sinnotas-gamepad-controller-type") || "";
    profile.controllerType = CONTROLLER_TYPE_OPTIONS.some((option) => option.value === storedType)
      ? (storedType as ControllerType | "")
      : "";
    profile.enabled = localStorage.getItem("sinnotas-gamepad-enabled") === "true";
    gamepadProfileActions.forEach((id, index) => {
      profile.bindings[id] = legacyGamepadBinding(
        localStorage.getItem(gamepadMappingActionKeys[index])
      );
    });
    localStorage.setItem(GAMEPAD_PROFILE_KEY, serializeGamepadProfile(profile));
  }
  return profile;
}

const gamepadProfile = loadGamepadProfile();

function persistGamepadProfile(): void {
  localStorage.setItem(GAMEPAD_PROFILE_KEY, serializeGamepadProfile(gamepadProfile));
}

/** Rellena cada select de mapeo con las etiquetas del tipo de mando elegido,
 * conservando el valor guardado si sigue siendo válido. */
function populateGamepadMappingSelects(): void {
  const connectedButtonCount = firstConnectedGamepad()?.buttons.length ?? 16;
  const savedButtonCount = gamepadProfileActions.reduce((count, id) => {
    const storedIndex = gamepadProfile.bindings[id];
    return storedIndex !== null ? Math.max(count, storedIndex + 1) : count;
  }, 16);
  const labels = buttonLabelsFor(
    gamepadControllerTypeSelect.value as ControllerType | "",
    Math.max(connectedButtonCount, savedButtonCount)
  );
  gamepadMappingSelects.forEach((select) => {
    const index = gamepadMappingSelects.indexOf(select);
    const previous = select.value ||
      (() => {
        const binding = gamepadProfile.bindings[gamepadProfileActions[index]];
        return binding === null ? "" : String(binding);
      })();
    select.replaceChildren();
    const none = document.createElement("option");
    none.value = "";
    none.textContent = translate("No asignado");
    select.appendChild(none);
    labels.forEach((label, index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = `${label}`;
      select.appendChild(option);
    });
    // Restaurar valor guardado solo si el índice sigue existiendo.
    select.value = previous;
  });
}

function updateGamepadStatus(): void {
  const conflicts = conflictingGamepadBindings(gamepadProfile);
  const warning = conflicts.length > 0
    ? ` · ${translate("Mando con mapeo duplicado")} (${conflicts.map((entry) => entry.index).join(", ")})`
    : "";
  if (!gamepadEnabledCheckbox.checked) {
    gamepadStatusIndicator.textContent = `${translate("Mando desactivado")}${warning}`;
    gamepadStatusIndicator.style.color = "var(--ls-text-muted)";
    return;
  }
  const gp = firstConnectedGamepad();
  if (gp) {
    gamepadStatusIndicator.textContent = `${translate("Mando conectado")}: ${gp.id}${warning}`;
  } else {
    gamepadStatusIndicator.textContent = `${translate("Mando no detectado")}${warning}`;
  }
  gamepadStatusIndicator.style.color = gp
    ? "var(--ls-bullet-color)"
    : "var(--ls-text-muted)";
}

/** Acción de gamepad: solo se ejecuta en la vista de flashcards y,
 * para calificar, únicamente tras haber revelado la respuesta. */
function handleGamepadButton(index: number): void {
  const h = getHost();
  if (!h.isFlashcardsView() || h.isExplorerActive()) return;
  // Un índice duplicado no dispara ninguna acción: antes ganaba el primer
  // `if` y el usuario no tenía forma de saber qué se estaba ejecutando.
  if (conflictingGamepadBindings(gamepadProfile).some((entry) => entry.index === index)) return;
  const idx = String(index);
  if (idx === gamepadBtnShowAnswer.value) {
    if (!h.isAnswerRevealed()) h.revealAnswer();
    return;
  }
  if (idx === gamepadBtnFocusMode.value) {
    h.toggleFocusMode();
    return;
  }
  if (idx === gamepadBtnUndoReview.value) {
    h.undoReview();
    return;
  }
  if (idx === gamepadBtnRedoReview.value) {
    h.redoReview();
    return;
  }
  // Calificar solo después de revelar (evita saltarse tarjetas por accidente).
  if (!h.isAnswerRevealed()) return;
  if (idx === gamepadBtnAgain.value) h.applyRating(1);
  else if (idx === gamepadBtnHard.value) h.applyRating(2);
  else if (idx === gamepadBtnGood.value) h.applyRating(3);
  else if (idx === gamepadBtnEasy.value) h.applyRating(4);
}

/** Desplaza la vista de Flashcards con el joystick (eje vertical). */
function handleGamepadAxes(gamepad: Gamepad): void {
  const h = getHost();
  if (!h.isFlashcardsView() || h.isExplorerActive()) return;
  const axes = gamepad.axes || [];
  let value = axes.length >= 2 ? axes[1] ?? 0 : 0;
  if (Math.abs(value) < 0.25 && axes.length >= 4) value = axes[3] ?? 0;
  if (!Number.isFinite(value) || Math.abs(value) < 0.25) return;

  const view = document.getElementById("view-flashcards");
  if (!view) return;
  // Primero el contenedor superior de la flashcard (#view-flashcards), que
  // envuelve cabecera, tarjeta y acciones: es el que debe desplazarse para ver
  // todo el contenido. El contenido interno (.flashcard-content) queda solo
  // como respaldo en modo focus, donde el panel superior tiene overflow hidden.
  const scrollRoot =
    h.findScrollableAncestor(view) ??
    view.querySelector<HTMLElement>(".flashcard-content");
  if (!scrollRoot) return;

  const maxScroll = scrollRoot.scrollHeight - scrollRoot.clientHeight;
  if (maxScroll <= 0) return;
  const speed = Math.sign(value) * Math.min(24, Math.ceil((Math.abs(value) - 0.25) * 40));
  const next = Math.max(0, Math.min(maxScroll, scrollRoot.scrollTop + speed));
  if (next === scrollRoot.scrollTop) return;
  scrollRoot.scrollTop = next;
}

function startGamepadPolling(): void {
  if (gamepadListener) return;
  // El listener usa detección de flanco: cada pulsación se dispara una sola
  // vez, aunque se mantenga el botón mantenido (evita el ráfago de toggles).
  gamepadListener = new GamepadListener(
    (buttonIndex) => handleGamepadButton(buttonIndex),
    (gamepad) => handleGamepadAxes(gamepad)
  );
  gamepadListener.start();
  updateGamepadStatus();
}

function stopGamepadPolling(): void {
  gamepadListener?.stop();
  gamepadListener = null;
  updateGamepadStatus();
}

export function configureGamepadPanel(next: GamepadPanelHost): void {
  host = next;
  gamepadEnabledCheckbox = document.getElementById("gamepad-enabled-checkbox") as HTMLInputElement;
  gamepadStatusIndicator = document.getElementById("gamepad-status-indicator") as HTMLElement;
  gamepadControllerTypeSelect = document.getElementById("gamepad-controller-type") as HTMLSelectElement;
  btnGamepadDetect = document.getElementById("btn-gamepad-detect") as HTMLButtonElement;
  gamepadBtnAgain = document.getElementById("gamepad-btn-again") as HTMLSelectElement;
  gamepadBtnHard = document.getElementById("gamepad-btn-hard") as HTMLSelectElement;
  gamepadBtnGood = document.getElementById("gamepad-btn-good") as HTMLSelectElement;
  gamepadBtnEasy = document.getElementById("gamepad-btn-easy") as HTMLSelectElement;
  gamepadBtnShowAnswer = document.getElementById("gamepad-btn-show-answer") as HTMLSelectElement;
  gamepadBtnFocusMode = document.getElementById("gamepad-btn-focus-mode") as HTMLSelectElement;
  gamepadBtnUndoReview = document.getElementById("gamepad-btn-undo-review") as HTMLSelectElement;
  gamepadBtnRedoReview = document.getElementById("gamepad-btn-redo-review") as HTMLSelectElement;
  gamepadMappingSelects = [
    gamepadBtnAgain,
    gamepadBtnHard,
    gamepadBtnGood,
    gamepadBtnEasy,
    gamepadBtnShowAnswer,
    gamepadBtnFocusMode,
    gamepadBtnUndoReview,
    gamepadBtnRedoReview,
  ];

  /** Rellena el selector de tipo de mando. */
  CONTROLLER_TYPE_OPTIONS.forEach((option) => {
    const el = document.createElement("option");
    el.value = option.value;
    el.textContent = option.label;
    gamepadControllerTypeSelect.appendChild(el);
  });

  // Cargar el perfil validado (migra las claves antiguas la primera vez).
  gamepadControllerTypeSelect.value = gamepadProfile.controllerType;
  syncCustomSelect(gamepadControllerTypeSelect);
  populateGamepadMappingSelects();
  gamepadMappingSelects.forEach((select, index) => {
    const binding = gamepadProfile.bindings[gamepadProfileActions[index]];
    select.value = binding === null ? "" : String(binding);
  });
  gamepadMappingSelects.forEach((select) => syncCustomSelect(select));
  gamepadEnabledCheckbox.checked = gamepadProfile.enabled;
  migrateSelect(gamepadControllerTypeSelect);
  gamepadMappingSelects.forEach((select) => migrateSelect(select));

  gamepadEnabledCheckbox.addEventListener("change", () => {
    gamepadProfile.enabled = gamepadEnabledCheckbox.checked;
    persistGamepadProfile();
    if (gamepadEnabledCheckbox.checked) startGamepadPolling();
    else stopGamepadPolling();
  });

  gamepadMappingSelects.forEach((select, index) => {
    select.addEventListener("change", () => {
      const id = gamepadProfileActions[index];
      const parsed = Number(select.value);
      gamepadProfile.bindings[id] = select.value !== "" && Number.isInteger(parsed) && parsed >= 0
        ? parsed
        : null;
      persistGamepadProfile();
      updateGamepadStatus();
    });
  });

  gamepadControllerTypeSelect.addEventListener("change", () => {
    gamepadProfile.controllerType = gamepadControllerTypeSelect.value as ControllerType | "";
    persistGamepadProfile();
    populateGamepadMappingSelects();
  });

  // Botón "Detectar mando": los navegadores solo exponen gamepads tras un gesto
  // del usuario, así que conviene un sondeo explícito con feedback.
  btnGamepadDetect.addEventListener("click", () => {
    gamepadStatusIndicator.textContent = translate("Buscando gamepad... pulse un botón...");
    gamepadStatusIndicator.style.color = "var(--ls-text-muted)";
    let attempts = 0;
    const probe = window.setInterval(() => {
      attempts += 1;
      const gp = firstConnectedGamepad();
      if (gp || attempts >= 20) {
        clearInterval(probe);
        if (!gamepadEnabledCheckbox.checked) {
          gamepadEnabledCheckbox.checked = true;
          gamepadProfile.enabled = true;
          persistGamepadProfile();
          startGamepadPolling();
        } else {
          updateGamepadStatus();
        }
      }
    }, 250);
  });

  window.addEventListener("gamepadconnected", () => {
    populateGamepadMappingSelects();
    if (!gamepadEnabledCheckbox.checked) {
      gamepadEnabledCheckbox.checked = true;
      gamepadProfile.enabled = true;
      persistGamepadProfile();
      startGamepadPolling();
    } else {
      updateGamepadStatus();
    }
  });
  window.addEventListener("gamepaddisconnected", () => {
    populateGamepadMappingSelects();
    updateGamepadStatus();
  });

  if (gamepadEnabledCheckbox.checked) startGamepadPolling();
  updateGamepadStatus();
}
