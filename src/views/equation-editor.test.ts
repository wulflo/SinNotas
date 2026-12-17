// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";

// KaTeX no funciona en el modo quirks de happy-dom. El editor solo depende
// de que `\htmlData{...}` conserve sus atributos en el DOM: un parser mínimo
// reproduce esa estructura y deja el resto como texto.
vi.mock("katex", () => {
  const readGroup = (source: string, openIndex: number): { content: string; end: number } => {
    let depth = 0;
    for (let index = openIndex; index < source.length; index += 1) {
      const char = source[index];
      if (char === "\\") {
        index += 1;
        continue;
      }
      if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) return { content: source.slice(openIndex + 1, index), end: index + 1 };
      }
    }
    return { content: source.slice(openIndex + 1), end: source.length };
  };
  const renderInto = (source: string, parent: HTMLElement): void => {
    let index = 0;
    let buffer = "";
    const flush = (): void => {
      if (buffer) parent.appendChild(document.createTextNode(buffer));
      buffer = "";
    };
    while (index < source.length) {
      if (source.startsWith("\\htmlData{", index)) {
        flush();
        const attributes = readGroup(source, index + "\\htmlData".length);
        const body = readGroup(source, attributes.end);
        const span = document.createElement("span");
        for (const part of attributes.content.split(",")) {
          const [key, value] = part.split("=").map((piece) => piece.trim());
          if (key) span.dataset[key] = value ?? "true";
        }
        renderInto(body.content, span);
        parent.appendChild(span);
        index = body.end;
      } else if (source.startsWith("\\frac", index)) {
        const numerator = readGroup(source, index + 5);
        const denominator = readGroup(source, numerator.end);
        renderInto(numerator.content, parent);
        renderInto(denominator.content, parent);
        index = denominator.end;
      } else if (source.startsWith("\\square", index)) {
        buffer += "□";
        index += "\\square".length;
      } else if (source.startsWith("\\displaystyle", index)) {
        index += "\\displaystyle".length;
      } else {
        buffer += source[index];
        index += 1;
      }
    }
    flush();
  };
  return {
    default: {
      render: (latex: string, element: HTMLElement) => {
        element.replaceChildren();
        renderInto(latex, element);
      },
      renderToString: (latex: string) => latex,
    },
  };
});

import { openEquationEditor } from "./equation-editor";

const canvas = (): HTMLElement => document.querySelector(".equation-canvas") as HTMLElement;

afterEach(() => {
  document.querySelector(".equation-modal-overlay")?.remove();
  document.body.replaceChildren();
});

afterEach(() => {
  document.querySelector(".equation-modal-overlay")?.remove();
  document.body.replaceChildren();
});

function insertFraction(): void {
  const button = [...document.querySelectorAll<HTMLButtonElement>(".equation-palette-button")]
    .find((candidate) => candidate.dataset.latex?.startsWith("\\frac"));
  button?.click();
}

function typeKey(key: string): void {
  canvas().focus();
  document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function symbolItem(text: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>("[data-eqitem]")]
    .find((element) => element.textContent?.trim() === text);
}

describe("lienzo de la ecuación", () => {  it("un clic normal en un símbolo coloca el cursor en su hueco y no lo selecciona", () => {
    openEquationEditor();
    insertFraction();
    typeKey("a");

    const symbol = symbolItem("a")!;
    const slotId = symbol.closest<HTMLElement>("[data-eqslot]")?.dataset.eqslot;
    symbol.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(document.querySelector('[data-eqitem][data-selected="true"]')).toBeNull();
    const activeSlot = document.querySelector<HTMLElement>('[data-eqslot][data-active="true"]');
    expect(activeSlot?.dataset.eqslot).toBe(slotId);
  });

  it("Shift+clic sí selecciona el ítem para envolverlo", () => {
    openEquationEditor();
    insertFraction();
    typeKey("a");

    symbolItem("a")!.dispatchEvent(new MouseEvent("click", { bubbles: true, shiftKey: true }));

    const selected = document.querySelector<HTMLElement>('[data-eqitem][data-selected="true"]');
    expect(selected?.textContent?.trim()).toBe("a");
  });

  it("un clic en la estructura entra en su primer hueco en vez de seleccionarla", () => {
    openEquationEditor();
    insertFraction();

    const fraction = [...document.querySelectorAll<HTMLElement>("[data-eqitem]")]
      .find((element) => element.querySelectorAll("[data-eqslot]").length >= 2)!;
    const innerSlotIds = [...fraction.querySelectorAll<HTMLElement>("[data-eqslot]")]
      .map((slot) => slot.dataset.eqslot);

    fraction.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(document.querySelector('[data-eqitem][data-selected="true"]')).toBeNull();
    const active = document.querySelector<HTMLElement>('[data-eqslot][data-active="true"]')?.dataset.eqslot;
    expect(innerSlotIds).toContain(active);
  });
});

describe("carrusel de categorías", () => {
  it("recorre las categorías con las flechas verticales", () => {
    openEquationEditor();
    const label = (): string | null | undefined =>
      document.querySelector(".equation-rail-current")?.textContent;
    expect(label()).toBe("Estructuras");

    const arrows = [...document.querySelectorAll<HTMLButtonElement>(".equation-rail-arrow")];
    expect(arrows).toHaveLength(2);
    arrows[1].click();
    expect(label()).toBe("Operadores");
    arrows[0].click();
    expect(label()).toBe("Estructuras");
  });

  it("el campo LaTeX es un textarea ampliable", () => {
    openEquationEditor();
    const latex = document.getElementById("equation-latex-input");
    expect(latex?.tagName).toBe("TEXTAREA");
    expect(latex?.getAttribute("rows")).toBe("2");
  });
});
