/**
 * Soporte de gamepad para flashcards (estilo contanki, sin dependencias).
 *
 * - Presets de los mandos más populares: etiquetan los botones según el mando
 *   para que el mapeo sea entendible (A/B/X/Y, ✕/○/□/△, B/A/Y/X...).
 * - Detección de conexión con nombre del dispositivo.
 * - Listener con detección de flanco: cada pulsación se dispara UNA sola vez,
 *   aunque el botón se mantenga mantenido.
 */

export type ControllerType = "xbox" | "playstation" | "switch" | "steamdeck" | "generic";

export interface ControllerPreset {
  id: ControllerType;
  label: string;
  /** Etiquetas para los botones 0..15 según el estándar W3C Gamepad. */
  buttons: string[];
}

const STANDARD_BUTTONS = [
  "Botón 0 (A/Cross)",
  "Botón 1 (B/Circle)",
  "Botón 2 (X/Square)",
  "Botón 3 (Y/Triangle)",
  "LB (L1)",
  "RB (R1)",
  "LT (L2)",
  "RT (R2)",
  "Select (Back)",
  "Start (Menu)",
  "L3 (Stick izq.)",
  "R3 (Stick der.)",
  "D-pad Arriba",
  "D-pad Abajo",
  "D-pad Izquierda",
  "D-pad Derecha",
];

export const CONTROLLER_PRESETS: Record<ControllerType, ControllerPreset> = {
  xbox: {
    id: "xbox",
    label: "Xbox (Series / One / 360)",
    buttons: [
      "A",
      "B",
      "X",
      "Y",
      "LB",
      "RB",
      "LT",
      "RT",
      "View (Back)",
      "Menu (Start)",
      "L3 (Stick izq.)",
      "R3 (Stick der.)",
      "D-pad Arriba",
      "D-pad Abajo",
      "D-pad Izquierda",
      "D-pad Derecha",
    ],
  },
  playstation: {
    id: "playstation",
    label: "PlayStation (DualSense / DualShock)",
    buttons: [
      "✕ (Cross)",
      "○ (Circle)",
      "□ (Square)",
      "△ (Triangle)",
      "L1",
      "R1",
      "L2",
      "R2",
      "Share / Create",
      "Options",
      "L3 (Stick izq.)",
      "R3 (Stick der.)",
      "D-pad Arriba",
      "D-pad Abajo",
      "D-pad Izquierda",
      "D-pad Derecha",
    ],
  },
  switch: {
    id: "switch",
    label: "Nintendo Switch (Pro Controller / Joy-Con)",
    // En el estándar W3C el mapeo de Nintendo queda en orden inverso:
    // 0=B, 1=A, 2=Y, 3=X.
    buttons: [
      "B",
      "A",
      "Y",
      "X",
      "L",
      "R",
      "ZL",
      "ZR",
      "Minus",
      "Plus",
      "L3 (Stick izq.)",
      "R3 (Stick der.)",
      "D-pad Arriba",
      "D-pad Abajo",
      "D-pad Izquierda",
      "D-pad Derecha",
    ],
  },
  steamdeck: {
    id: "steamdeck",
    label: "Steam Deck",
    buttons: [
      "A",
      "B",
      "X",
      "Y",
      "L1",
      "R1",
      "L2",
      "R2",
      "View",
      "Menu",
      "L3 (Stick izq.)",
      "R3 (Stick der.)",
      "D-pad Arriba",
      "D-pad Abajo",
      "D-pad Izquierda",
      "D-pad Derecha",
    ],
  },
  generic: {
    id: "generic",
    label: "Genérico (estándar W3C)",
    buttons: STANDARD_BUTTONS,
  },
};

export const CONTROLLER_TYPE_OPTIONS: Array<{ value: ControllerType | ""; label: string }> = [
  { value: "", label: "Detectado automáticamente" },
  { value: "xbox", label: CONTROLLER_PRESETS.xbox.label },
  { value: "playstation", label: CONTROLLER_PRESETS.playstation.label },
  { value: "switch", label: CONTROLLER_PRESETS.switch.label },
  { value: "steamdeck", label: CONTROLLER_PRESETS.steamdeck.label },
  { value: "generic", label: CONTROLLER_PRESETS.generic.label },
];

/** Devuelve etiquetas para todos los botones expuestos por el mando. */
export function buttonLabelsFor(type: ControllerType | "", buttonCount = 16): string[] {
  const labels = [...(type === "" ? STANDARD_BUTTONS : CONTROLLER_PRESETS[type].buttons)];
  const count = Math.max(16, Math.floor(buttonCount));
  while (labels.length < count) labels.push(`Botón ${labels.length}`);
  return labels;
}

/** Primer gamepad conectado, o null. Los navegadores dejan objetos
 * desconectados en `getGamepads()`: sin este filtro el listener sigue activo
 * después de desenchufar el mando. */
export function firstConnectedGamepad(): Gamepad | null {
  const gamepads = navigator.getGamepads();
  for (const gp of gamepads) {
    if (gp?.connected) return gp;
  }
  return null;
}

/** Acciones de repaso que se pueden asignar a un botón. */
export const GAMEPAD_ACTION_IDS = [
  "again",
  "hard",
  "good",
  "easy",
  "showAnswer",
  "focusMode",
  "undo",
  "redo",
] as const;
export type GamepadActionId = (typeof GAMEPAD_ACTION_IDS)[number];

export const GAMEPAD_PROFILE_VERSION = 1;

export interface GamepadProfile {
  version: number;
  controllerType: ControllerType | "";
  enabled: boolean;
  bindings: Record<GamepadActionId, number | null>;
}

export function defaultGamepadProfile(): GamepadProfile {
  const bindings = {} as Record<GamepadActionId, number | null>;
  GAMEPAD_ACTION_IDS.forEach((id) => { bindings[id] = null; });
  return { version: GAMEPAD_PROFILE_VERSION, controllerType: "", enabled: false, bindings };
}

/** Parsea y valida un perfil guardado. Nunca confía en `localStorage`.
 * Ante cualquier problema devuelve el perfil por defecto. */
export function parseGamepadProfile(raw: string | null): GamepadProfile {
  const fallback = defaultGamepadProfile();
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return fallback;
    const candidate = parsed as Partial<GamepadProfile>;
    if (candidate.version !== GAMEPAD_PROFILE_VERSION) return fallback;
    const controllerType =
      candidate.controllerType === "" ||
      (typeof candidate.controllerType === "string" &&
        candidate.controllerType in CONTROLLER_PRESETS)
        ? (candidate.controllerType as ControllerType | "")
        : "";
    const bindings = { ...fallback.bindings };
    for (const id of GAMEPAD_ACTION_IDS) {
      const value = candidate.bindings?.[id];
      bindings[id] = typeof value === "number" && Number.isInteger(value) && value >= 0
        ? value
        : null;
    }
    return {
      version: GAMEPAD_PROFILE_VERSION,
      controllerType,
      enabled: candidate.enabled === true,
      bindings,
    };
  } catch {
    return fallback;
  }
}

export function serializeGamepadProfile(profile: GamepadProfile): string {
  return JSON.stringify(profile);
}

/** Índices asignados a más de una acción (antes ganaba el primer `if`). */
export function conflictingGamepadBindings(
  profile: GamepadProfile
): Array<{ index: number; actions: GamepadActionId[] }> {
  const byIndex = new Map<number, GamepadActionId[]>();
  GAMEPAD_ACTION_IDS.forEach((id) => {
    const index = profile.bindings[id];
    if (index === null) return;
    const actions = byIndex.get(index) ?? [];
    actions.push(id);
    byIndex.set(index, actions);
  });
  return Array.from(byIndex.entries())
    .filter(([, actions]) => actions.length > 1)
    .map(([index, actions]) => ({ index, actions }))
    .sort((a, b) => a.index - b.index);
}

/**
 * Índices de botón pulsados en un instante.
 *
 * En el estándar W3C los ejes 2 y 3 son el stick derecho (X/Y), no los
 * gatillos: interpretarlos como LT/RT hacía que mover el stick derecho hacia
 * la derecha o abajo calificara tarjetas. Los gatillos viven en `buttons[6]`
 * y `buttons[7]`; solo en mandos no estándar se aceptan además como ejes 4/5.
 */
export function pressedButtonIndexes(
  buttons: readonly GamepadButton[],
  axes: readonly number[],
  mapping: GamepadMappingType
): Set<number> {
  const pressed = new Set<number>();
  buttons.forEach((button, index) => {
    // `pressed` cubre botones digitales; los analógicos (gatillos) usan value.
    if (button.pressed || button.value > 0.1) pressed.add(index);
  });

  if (mapping !== "standard") {
    // Algunos mandos genéricos exponen los gatillos como ejes, normalmente
    // con recorrido 0..1 (o -1..1 en reposo/pulsado).
    const triggerValue = (axis: number | undefined): number => {
      if (typeof axis !== "number" || !Number.isFinite(axis)) return 0;
      return axis < 0 ? (axis + 1) / 2 : axis;
    };
    if (triggerValue(axes[4]) > 0.5) pressed.add(6);
    if (triggerValue(axes[5]) > 0.5) pressed.add(7);
  }

  return pressed;
}

/**
 * Listener de pulsaciones con detección de flanco de subida:
 * cada botón se reporta una sola vez por pulsación, aunque se mantenga.
 */
export class GamepadListener {
  private intervalId: number | null = null;
  private readonly tracker = new GamepadStateTracker();

  constructor(
    private readonly onPress: (buttonIndex: number, gamepad: Gamepad) => void,
    private readonly onPoll?: (gamepad: Gamepad) => void,
    private readonly pollMs = 60,
    private readonly onRelease?: (buttonIndex: number, gamepad: Gamepad) => void
  ) {}

  get running(): boolean {
    return this.intervalId !== null;
  }

  start(): void {
    if (this.intervalId !== null) return;
    this.tracker.reset();
    this.intervalId = window.setInterval(() => this.poll(), this.pollMs);
  }

  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.tracker.reset();
  }

  private poll(): void {
    const gamepad = firstConnectedGamepad();
    if (!gamepad) {
      this.tracker.reset();
      return;
    }

    const diff = this.tracker.update(
      gamepad.buttons,
      gamepad.axes || [],
      gamepad.mapping
    );
    diff.released.forEach((index) => this.onRelease?.(index, gamepad));
    diff.pressed.forEach((index) => this.onPress(index, gamepad));
    this.onPoll?.(gamepad);
  }
}

/** Estado discretizado de un eje con histéresis: evita disparos repetidos
 * cuando el stick oscila alrededor del umbral. */
export function axisButtonState(
  value: number,
  previous: boolean,
  pressThreshold = 0.6,
  releaseThreshold = 0.4
): boolean {
  if (!Number.isFinite(value)) return false;
  if (previous) return value > releaseThreshold;
  return value > pressThreshold;
}

/** Diff de estado entre dos polls: flanco de subida y de bajada. */
export interface GamepadStateDiff {
  pressed: number[];
  released: number[];
}

export class GamepadStateTracker {
  private previousPressed = new Set<number>();

  update(
    buttons: readonly GamepadButton[],
    axes: readonly number[],
    mapping: GamepadMappingType
  ): GamepadStateDiff {
    const current = pressedButtonIndexes(buttons, axes, mapping);
    const pressed = Array.from(current).filter((index) => !this.previousPressed.has(index));
    const released = Array.from(this.previousPressed).filter((index) => !current.has(index));
    this.previousPressed = current;
    return { pressed, released };
  }

  reset(): void {
    this.previousPressed.clear();
  }
}

/** Migración de una clave antigua: ausente significa «No asignado», no 0. */
export function legacyGamepadBinding(raw: string | null): number | null {
  if (raw === null || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : null;
}
