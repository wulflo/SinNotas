// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import {
  LEARNING_MODE_STORAGE_KEY,
  applyLearningMode,
  readLearningMode,
  renderLearningSwitch,
  writeLearningMode,
} from "./learning-mode";

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("modo aprendizaje", () => {
  it("lee solo «true» y por defecto está apagado", () => {
    expect(readLearningMode(storage())).toBe(false);
    expect(readLearningMode(storage({ [LEARNING_MODE_STORAGE_KEY]: "false" }))).toBe(false);
    expect(readLearningMode(storage({ [LEARNING_MODE_STORAGE_KEY]: "true" }))).toBe(true);
  });

  it("escribe la preferencia y tolera almacenamiento bloqueado", () => {
    const store = storage();
    writeLearningMode(store, true);
    expect(store.data.get(LEARNING_MODE_STORAGE_KEY)).toBe("true");
    const broken = {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
    };
    expect(readLearningMode(broken)).toBe(false);
    expect(() => writeLearningMode(broken, true)).not.toThrow();
  });
});

describe("renderLearningSwitch", () => {
  it("refleja el modo en el interruptor y en la raíz", () => {
    const toggle = document.createElement("button");
    toggle.innerHTML = "<strong></strong><small></small>";
    const root = document.createElement("div");
    renderLearningSwitch({ toggle, root }, true);
    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(toggle.classList.contains("is-active")).toBe(true);
    expect(root.classList.contains("is-learning-mode")).toBe(true);
    expect(toggle.querySelector("strong")?.textContent).toBe("Aprendizaje");
    renderLearningSwitch({ toggle, root }, false);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(root.classList.contains("is-learning-mode")).toBe(false);
  });
});

describe("applyLearningMode", () => {
  it("persiste y aplica el modo con aviso", () => {
    const calls: string[] = [];
    const host = {
      setIncludeAllCards: (include: boolean) => calls.push('include:' + include),
      restartQueue: () => calls.push('restart'),
      updateSwitch: () => calls.push('switch'),
      render: () => calls.push('render'),
      showToast: (message: string) => calls.push('toast:' + message),
    };
    applyLearningMode(true, host);
    expect(calls.slice(0, 4)).toEqual(['include:true', 'restart', 'switch', 'render']);
    expect(calls[4]).toContain('activado');
    expect(localStorage.getItem(LEARNING_MODE_STORAGE_KEY)).toBe('true');
    applyLearningMode(false, host);
    expect(localStorage.getItem(LEARNING_MODE_STORAGE_KEY)).toBe('false');
    expect(calls[calls.length - 1]).toContain('desactivado');
  });
});
