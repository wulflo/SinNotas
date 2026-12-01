import { describe, expect, it } from "vitest";
import {
  CONTROLLER_PRESETS,
  CONTROLLER_TYPE_OPTIONS,
  buttonLabelsFor,
  conflictingGamepadBindings,
  axisButtonState,
  defaultGamepadProfile,
  parseGamepadProfile,
  pressedButtonIndexes,
  serializeGamepadProfile,
  GamepadStateTracker,
  legacyGamepadBinding,
  type ControllerType,
} from "./gamepad";

function fakeButton(value = 0, pressed = false): GamepadButton {
  return { value, pressed, touched: pressed } as GamepadButton;
}

describe("gamepad presets", () => {
  it("cada preset tiene 16 botones etiquetados", () => {
    (Object.keys(CONTROLLER_PRESETS) as ControllerType[]).forEach((key) => {
      expect(CONTROLLER_PRESETS[key].buttons).toHaveLength(16);
      CONTROLLER_PRESETS[key].buttons.forEach((label) => {
        expect(label.length).toBeGreaterThan(0);
      });
    });
  });

  it("automático ('') devuelve las etiquetas genéricas W3C", () => {
    const labels = buttonLabelsFor("");
    expect(labels).toHaveLength(16);
    expect(labels[0]).toContain("0");
  });

  it("etiqueta botones adicionales cuando el mando expone más de 16", () => {
    const labels = buttonLabelsFor("xbox", 18);
    expect(labels).toHaveLength(18);
    expect(labels[16]).toBe("Botón 16");
    expect(labels[17]).toBe("Botón 17");
  });

  it("PlayStation etiqueta el botón 0 como ✕ y el 3 como △", () => {
    const labels = buttonLabelsFor("playstation");
    expect(labels[0]).toContain("✕");
    expect(labels[3]).toContain("△");
  });

  it("Nintendo invierte A/B e X/Y respecto al orden Xbox (mapeo W3C)", () => {
    const nintendo = buttonLabelsFor("switch");
    const xbox = buttonLabelsFor("xbox");
    expect(nintendo[0]).toBe("B");
    expect(nintendo[1]).toBe("A");
    expect(xbox[0]).toBe("A");
    expect(xbox[1]).toBe("B");
  });

  it("las opciones del selector cubren los 5 tipos + automático", () => {
    const values = CONTROLLER_TYPE_OPTIONS.map((o) => o.value);
    expect(values).toContain("");
    expect(values).toContain("xbox");
    expect(values).toContain("playstation");
    expect(values).toContain("switch");
    expect(values).toContain("steamdeck");
    expect(values).toContain("generic");
  });
});

describe("pressedButtonIndexes", () => {
  const axes = (values: number[]): number[] => values;

  it("detecta individualmente los 16 botones estándar", () => {
    for (let index = 0; index < 16; index += 1) {
      const buttons = Array.from({ length: 16 }, () => fakeButton());
      buttons[index] = fakeButton(0, true);
      expect(pressedButtonIndexes(buttons, [], "standard")).toEqual(new Set([index]));
    }
  });

  it("detecta índices extendidos que exponen algunos mandos", () => {
    const buttons = Array.from({ length: 20 }, () => fakeButton());
    buttons[19] = fakeButton(0, true);
    expect(pressedButtonIndexes(buttons, [], "standard")).toEqual(new Set([19]));
  });

  it("no interpreta el stick derecho (ejes 2/3) como gatillos", () => {
    const buttons = Array.from({ length: 8 }, () => fakeButton());
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0.9, 0]), "")).toEqual(new Set());
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0, 0.9]), "standard")).toEqual(new Set());
  });

  it("reconoce los gatillos analógicos como botones 6/7", () => {
    const buttons = Array.from({ length: 8 }, () => fakeButton());
    buttons[6] = fakeButton(0.8);
    buttons[7] = fakeButton(0.7);
    expect(pressedButtonIndexes(buttons, [], "standard")).toEqual(new Set([6, 7]));
  });

  it("en mandos no estándar acepta los ejes 4/5 como LT/RT", () => {
    const buttons = Array.from({ length: 8 }, () => fakeButton());
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0, 0, 0.9, 0]), "")).toEqual(new Set([6]));
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0, 0, 0, 0.9]), "")).toEqual(new Set([7]));
  });

  it("en mandos estándar ignora los ejes 4/5", () => {
    const buttons = Array.from({ length: 8 }, () => fakeButton());
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0, 0, 0.9, 0.9]), "standard")).toEqual(
      new Set()
    );
  });

  it("acepta gatillos con recorrido -1..1 en mandos no estándar", () => {
    const buttons = Array.from({ length: 8 }, () => fakeButton());
    expect(pressedButtonIndexes(buttons, axes([0, 0, 0, 0, 0.8, -1]), "")).toEqual(new Set([6]));
  });
});

describe("GamepadStateTracker", () => {
  const buttons = (pressed: number[]): GamepadButton[] =>
    Array.from({ length: 16 }, (_, index) => fakeButton(0, pressed.includes(index)));

  it("reporta el flanco de subida una sola vez", () => {
    const tracker = new GamepadStateTracker();
    expect(tracker.update(buttons([0]), [], "standard").pressed).toEqual([0]);
    expect(tracker.update(buttons([0]), [], "standard").pressed).toEqual([]);
  });

  it("reporta también el flanco de bajada", () => {
    const tracker = new GamepadStateTracker();
    tracker.update(buttons([1]), [], "standard");
    expect(tracker.update(buttons([]), [], "standard").released).toEqual([1]);
  });

  it("al desconectar, reset hace que el siguiente botón cuente como pulsación", () => {
    const tracker = new GamepadStateTracker();
    tracker.update(buttons([2]), [], "standard");
    tracker.reset();
    expect(tracker.update(buttons([2]), [], "standard").pressed).toEqual([2]);
  });
});

describe("axisButtonState (histéresis)", () => {
  it("no oscila alrededor del umbral", () => {
    expect(axisButtonState(0.55, false)).toBe(false);
    expect(axisButtonState(0.65, false)).toBe(true);
    expect(axisButtonState(0.45, true)).toBe(true);
    expect(axisButtonState(0.35, true)).toBe(false);
  });
});

describe("perfil de gamepad", () => {
  it("rechaza JSON corrupto y versiones desconocidas", () => {
    expect(parseGamepadProfile("no es JSON").bindings.again).toBeNull();
    expect(parseGamepadProfile('{"version":99}').bindings.again).toBeNull();
    expect(parseGamepadProfile(null).enabled).toBe(false);
  });

  it("conserva solo índices enteros no negativos y tipos conocidos", () => {
    const raw = JSON.stringify({
      version: 1,
      controllerType: "xbox",
      enabled: true,
      bindings: { again: 3, hard: -1, good: 2.5, easy: 7 },
    });
    const profile = parseGamepadProfile(raw);
    expect(profile.enabled).toBe(true);
    expect(profile.controllerType).toBe("xbox");
    expect(profile.bindings).toMatchObject({ again: 3, hard: null, good: null, easy: 7 });
    expect(profile.bindings.showAnswer).toBeNull();
  });

  it("round-trip por JSON", () => {
    const profile = defaultGamepadProfile();
    profile.enabled = true;
    profile.bindings.again = 1;
    expect(parseGamepadProfile(serializeGamepadProfile(profile))).toEqual(profile);
  });

  it("detecta índices duplicados", () => {
    const profile = defaultGamepadProfile();
    profile.bindings.again = 0;
    profile.bindings.good = 0;
    profile.bindings.easy = 3;
    expect(conflictingGamepadBindings(profile)).toEqual([
      { index: 0, actions: ["again", "good"] },
    ]);
  });
});

describe("legacyGamepadBinding", () => {
  it("una clave ausente no se convierte en el botón 0", () => {
    expect(legacyGamepadBinding(null)).toBeNull();
    expect(legacyGamepadBinding("")).toBeNull();
  });

  it("acepta solo índices enteros no negativos", () => {
    expect(legacyGamepadBinding("7")).toBe(7);
    expect(legacyGamepadBinding("-1")).toBeNull();
    expect(legacyGamepadBinding("2.5")).toBeNull();
    expect(legacyGamepadBinding("basura")).toBeNull();
  });
});
