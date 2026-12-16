import { describe, expect, it } from "vitest";
import { serializeEquation } from "./equation-model";
import { parseEquationLatex } from "./equation-parse";

const roundTrip = (latex: string): string =>
  serializeEquation(parseEquationLatex(latex).state);

describe("parseEquationLatex", () => {
  it("reconoce estructuras y las vuelve a serializar", () => {
    expect(roundTrip("\\frac{a}{b}")).toBe("\\frac{a}{b}");
    expect(roundTrip("x^{2}+y_{1}")).toBe("x^{2}+y_{1}");
    expect(roundTrip("\\sqrt[3]{x}")).toBe("\\sqrt[3]{x}");
    expect(roundTrip("\\sqrt{x+1}")).toBe("\\sqrt{x+1}");
    expect(roundTrip("\\binom{n}{k}")).toBe("\\binom{n}{k}");
    expect(roundTrip("\\vec{v}")).toBe("\\vec{v}");
  });

  it("combina índice y exponente en una sola estructura", () => {
    // Los espacios matemáticos se normalizan (no cambian el resultado).
    expect(roundTrip("\\int_{0}^{1} f(x)\\,dx")).toBe("\\int_{0}^{1}f(x)\\,dx");
    expect(roundTrip("x_{a}^{b}")).toBe("x_{a}^{b}");
  });

  it("reconoce delimitadores ajustables y entornos", () => {
    expect(roundTrip("\\left(x+1\\right)")).toBe("\\left(x+1\\right)");
    expect(roundTrip("\\begin{pmatrix}a & b\\\\c & d\\end{pmatrix}")).toBe(
      "\\begin{pmatrix}a & b\\\\c & d\\end{pmatrix}"
    );
    expect(roundTrip("\\begin{cases}x & 1\\\\y & 2\\end{cases}")).toBe(
      "\\begin{cases}x & 1\\\\y & 2\\end{cases}"
    );
  });

  it("conserva comandos desconocidos como símbolos opacos", () => {
    expect(roundTrip("\\text{hola}")).toBe("\\text{hola}");
    expect(roundTrip("\\alpha + \\beta")).toBe("\\alpha+\\beta");
  });

  it("no pierde texto con llaves sin cerrar", () => {
    const parsed = parseEquationLatex("\\frac{a");
    expect(parsed.complete).toBe(false);
    expect(serializeEquation(parsed.state)).toContain("\\frac{a}");
  });
});

describe("marcas de hueco vacío", () => {
  it("\\square no se queda como símbolo al parsear", () => {
    const parsed = parseEquationLatex(String.raw`\frac{\square}{\square}`);
    const template = parsed.state.root.items[0];
    expect(template.kind).toBe("template");
    if (template.kind !== "template") return;
    expect(template.slots).toHaveLength(2);
    const symbols = template.slots.flatMap((slot) => slot.items);
    expect(symbols).toEqual([]);
  });
});
