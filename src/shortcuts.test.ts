// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  SHORTCUT_DEFINITIONS,
  SHORTCUT_GROUPS,
  assignBinding,
  formatShortcut,
  getBinding,
  loadCustomBindings,
  matchesShortcut,
  normalizeShortcutEvent,
  resetBinding,
  validateShortcut,
} from "./shortcuts";

function key(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", init);
}

describe("normalización de atajos", () => {
  it("usa code y trata Ctrl y Cmd como Mod", () => {
    expect(normalizeShortcutEvent(key({ key: "c", code: "KeyC", ctrlKey: true, shiftKey: true })))
      .toBe("Mod+Shift+C");
    expect(normalizeShortcutEvent(key({ key: "c", code: "KeyC", metaKey: true, shiftKey: true })))
      .toBe("Mod+Shift+C");
  });

  it("normaliza dígitos, barra y espacio", () => {
    expect(normalizeShortcutEvent(key({ key: "1", code: "Digit1", altKey: true }))).toBe("Alt+1");
    expect(normalizeShortcutEvent(key({ key: "/", code: "Slash", ctrlKey: true }))).toBe("Mod+/");
    expect(normalizeShortcutEvent(key({ key: " ", code: "Space", ctrlKey: true }))).toBe("Mod+Space");
  });

  it("normaliza corchetes desde code aunque WebKitGTK no entregue key", () => {
    expect(normalizeShortcutEvent(key({ key: "[", code: "BracketLeft", altKey: true }))).toBe("Alt+[");
    expect(normalizeShortcutEvent(key({ key: "", code: "BracketLeft", altKey: true }))).toBe("Alt+[");
    expect(normalizeShortcutEvent(key({ key: " ", code: "BracketRight", altKey: true }))).toBe("Alt+]");
  });

  it("resuelve Tab desde code aunque el WebView no entregue key", () => {
    // No es exclusivo de Linux: cualquier WebView puede dejar `key` vacío o
    // como "Unidentified". La combinación debe seguir siendo "Tab".
    expect(normalizeShortcutEvent(key({ key: "", code: "Tab" }), true)).toBe("Tab");
    expect(normalizeShortcutEvent(key({ key: "Unidentified", code: "Tab" }), true)).toBe("Tab");
    expect(matchesShortcut(key({ key: "", code: "Tab" }), "indent")).toBe(true);
  });

  it("rechaza teclas sueltas y modificadores", () => {
    expect(normalizeShortcutEvent(key({ key: "a", code: "KeyA" }))).toBeNull();
    expect(normalizeShortcutEvent(key({ key: "Shift", code: "ShiftLeft", shiftKey: true }))).toBeNull();
  });

  it("acepta teclas sueltas cuando se piden explícitamente", () => {
    expect(normalizeShortcutEvent(key({ key: "Enter", code: "Enter" }), true)).toBe("Enter");
    expect(normalizeShortcutEvent(key({ key: "Tab", code: "Tab", shiftKey: true }), true))
      .toBe("Shift+Tab");
  });

  it("normaliza el Shift+Tab de GTK (ISO_Left_Tab) como desangrar", () => {
    // En X11/GTK, Shift+Tab puede llegar como ISO_Left_Tab con shiftKey=false
    // porque el modificador queda consumido por el keysym. Sin esto no había
    // coincidencia y el navegador movía el foco a otro bullet (Tab normal).
    const backtab = key({ key: "ISO_Left_Tab", code: "Tab" });
    expect(normalizeShortcutEvent(backtab, true)).toBe("Shift+Tab");
    expect(matchesShortcut(backtab, "outdent")).toBe(true);
    expect(matchesShortcut(backtab, "indent")).toBe(false);
    expect(matchesShortcut(key({ key: "BackTab", code: "Tab" }), "outdent")).toBe(true);
    expect(normalizeShortcutEvent(key({ key: "Tab", code: "Tab" }), true)).toBe("Tab");
  });

  it("formatea Mod como Ctrl/Cmd y las flechas como símbolos", () => {
    expect(formatShortcut("Mod+Shift+C")).toBe("Ctrl/Cmd+Shift+C");
    expect(formatShortcut("Shift+ArrowUp")).toBe("Shift+↑");
  });
});

describe("asignación de atajos", () => {
  beforeEach(() => localStorage.clear());

  it("devuelve los valores por defecto sin personalizaciones", () => {
    expect(getBinding("createCard")).toBe("Alt+R");
    expect(getBinding("createClozeCard")).toBe("Alt+C");
    expect(getBinding("createIndividualClozeCard")).toBe("Alt+Shift+C");
    expect(getBinding("removeCards")).toBe("Alt+Shift+T");
    expect(getBinding("insertTemplate")).toBe("Alt+T");
    expect(getBinding("insertCallout")).toBe("Alt+K");
    expect(getBinding("searchPage")).toBe("Alt+S");
    expect(loadCustomBindings()).toEqual({});
  });

  it("cada atajo tiene sección y los valores por defecto no se repiten", () => {
    const groups = new Set(SHORTCUT_GROUPS.map((group) => group.id));
    for (const definition of SHORTCUT_DEFINITIONS) {
      expect(groups.has(definition.group), definition.id).toBe(true);
    }
    const bindings = SHORTCUT_DEFINITIONS.map((definition) => definition.defaultBinding);
    expect(new Set(bindings).size).toBe(bindings.length);
    expect(getBinding("openSettings")).toBe("Mod+,");
    expect(getBinding("openTodayJournal")).toBe("Alt+Shift+J");
  });

  it("detecta un atajo ya usado por otra acción", () => {
    const result = validateShortcut("removeCards", "Alt+R");
    expect(result).toEqual({
      ok: false,
      reason: "duplicate",
      conflictLabel: "Crear tarjeta básica desde la selección",
    });
  });

  it("detecta combinaciones reservadas por otros handlers", () => {
    expect(validateShortcut("createCard", "Mod+V")).toMatchObject({ ok: false, reason: "reserved" });
  });

  it("rechaza combinaciones sin modificador salvo en atajos de una tecla", () => {
    expect(validateShortcut("createCard", null)).toMatchObject({ ok: false, reason: "invalid" });
    expect(validateShortcut("createCard", "Enter")).toMatchObject({ ok: false, reason: "invalid" });
    expect(validateShortcut("newBullet", "Enter")).toEqual({ ok: true });
  });

  it("guarda, aplica y restablece una combinación válida", () => {
    expect(assignBinding("createCard", "Alt+J")).toEqual({ ok: true });
    expect(getBinding("createCard")).toBe("Alt+J");
    expect(matchesShortcut(key({ key: "j", code: "KeyJ", altKey: true }), "createCard"))
      .toBe(true);
    expect(matchesShortcut(key({ key: "r", code: "KeyR", altKey: true }), "createCard"))
      .toBe(false);

    resetBinding("createCard");
    expect(getBinding("createCard")).toBe("Alt+R");
    expect(loadCustomBindings()).toEqual({});
  });

  it("no guarda una combinación en conflicto", () => {
    expect(assignBinding("findInNote", "Alt+S")).toMatchObject({ ok: false, reason: "duplicate" });
    expect(getBinding("findInNote")).toBe("Mod+F");
  });

  it("aplica un atajo con corchete aunque el evento llegue sin key", () => {
    expect(assignBinding("createCard", "Alt+[")).toEqual({ ok: true });
    expect(matchesShortcut(key({ key: "", code: "BracketLeft", altKey: true }), "createCard"))
      .toBe(true);
    resetBinding("createCard");
  });
});
