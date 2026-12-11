import { describe, expect, it } from "vitest";
import {
  EQUATION_HISTORY_LIMIT,
  commitEquation,
  createEquationHistory,
  createEquationState,
  deleteBackwardEquation,
  equationSlots,
  insertEquationSymbol,
  insertEquationTemplate,
  moveEquationSlot,
  redoEquation,
  serializeEquation,
  toggleEquationItemSelection,
  undoEquation,
  wrapEquationSelection,
  wrapActiveEquationSlot,
} from "./equation-model";

describe("equation-model", () => {
  it("serializa símbolos y plantillas con sus huecos", () => {
    let state = createEquationState();
    state = insertEquationSymbol(state, "a");
    state = insertEquationTemplate(state, "\\frac{#1}{#2}");
    state = insertEquationSymbol(state, "b");
    // El hueco activo es el primero de la fracción.
    expect(serializeEquation(state)).toBe("a\\frac{b}{\\square}");
  });

  it("anida plantillas y serializa el hueco activo en preview", () => {
    let state = createEquationState();
    state = insertEquationTemplate(state, "\\sqrt{#1}");
    state = insertEquationTemplate(state, "#1^{#2}");
    state = insertEquationSymbol(state, "x");
    const latex = serializeEquation(state, { forPreview: true });
    expect(latex).toContain("\\sqrt{");
    expect(latex).toContain("\\htmlData{eqslot=");
    expect(latex).toContain("active=true");
    // Todos los huecos se envuelven; los vacíos quedan como \square.
    expect(latex).toContain("\\square");
  });

  it("navega los huecos en ciclo", () => {
    let state = createEquationState();
    state = insertEquationTemplate(state, "\\frac{#1}{#2}");
    const slots = equationSlots(state);
    expect(slots).toHaveLength(3); // raíz + 2 huecos
    expect(state.activeSlotId).toBe(slots[1].id);
    state = moveEquationSlot(state, 1);
    expect(state.activeSlotId).toBe(slots[2].id);
    state = moveEquationSlot(state, 1);
    expect(state.activeSlotId).toBe(slots[0].id);
    state = moveEquationSlot(state, -1);
    expect(state.activeSlotId).toBe(slots[2].id);
  });

  it("borra el último símbolo y, si el hueco está vacío, la plantilla", () => {
    let state = createEquationState();
    state = insertEquationTemplate(state, "\\frac{#1}{#2}");
    const rootId = state.root.id;
    state = insertEquationSymbol(state, "x");
    state = deleteBackwardEquation(state);
    expect(serializeEquation(state)).toBe("\\frac{\\square}{\\square}");
    state = deleteBackwardEquation(state);
    expect(serializeEquation(state)).toBe("");
    expect(state.activeSlotId).toBe(rootId);
  });

  it("envuelve el contenido del hueco activo en una plantilla", () => {
    let state = createEquationState();
    state = insertEquationSymbol(state, "a");
    state = insertEquationSymbol(state, "+b");
    state = wrapActiveEquationSlot(state, "\\left(#1\\right)");
    expect(serializeEquation(state)).toBe("\\left(a+b\\right)");
  });

  it("deshacer y rehacer respetan el límite del historial", () => {
    let history = createEquationHistory(createEquationState());
    for (let index = 0; index < EQUATION_HISTORY_LIMIT + 5; index += 1) {
      history = commitEquation(history, insertEquationSymbol(history.present, "x"));
    }
    expect(history.past).toHaveLength(EQUATION_HISTORY_LIMIT);
    const undone = undoEquation(history);
    expect(serializeEquation(undone.present)).toHaveLength(
      serializeEquation(history.present).length - 1
    );
    expect(serializeEquation(redoEquation(undone).present)).toBe(
      serializeEquation(history.present)
    );
  });
});

describe("selección y envoltura", () => {
  it("selecciona ítems, extiende el rango con shift y los envuelve", () => {
    let state = createEquationState();
    state = insertEquationSymbol(state, "a");
    state = insertEquationSymbol(state, "+");
    state = insertEquationSymbol(state, "b");
    const ids = state.root.items.map((item) => item.id);

    state = toggleEquationItemSelection(state, ids[0]);
    expect(state.selection).toEqual([ids[0]]);
    state = toggleEquationItemSelection(state, ids[2], true);
    expect(state.selection).toEqual(ids);

    state = wrapEquationSelection(state, "\left(#1\right)");
    expect(serializeEquation(state)).toBe("\left(a+b\right)");
    expect(state.selection).toBeUndefined();
  });

  it("volver a pulsar el mismo ítem lo deselecciona", () => {
    let state = createEquationState();
    state = insertEquationSymbol(state, "x");
    const id = state.root.items[0].id;
    state = toggleEquationItemSelection(state, id);
    state = toggleEquationItemSelection(state, id);
    expect(state.selection).toBeUndefined();
  });

  it("sin selección, envuelve todo el hueco activo", () => {
    let state = createEquationState();
    state = insertEquationSymbol(state, "a");
    state = wrapEquationSelection(state, "\sqrt{#1}");
    expect(serializeEquation(state)).toBe("\sqrt{a}");
  });
});
