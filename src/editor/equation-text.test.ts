import { describe, expect, it } from "vitest";
import { findEquationAtCaret, insertEquationText, wrapEquation } from "./equation-text";
import { renderMarkdownToHtml } from "./markdown";

describe("wrapEquation", () => {
  it("genera en línea con $ simples y en bloque en líneas propias", () => {
    expect(wrapEquation("a+b", "inline")).toBe("$a+b$");
    expect(wrapEquation("a+b", "block")).toBe("$$\na+b\n$$");
  });

  it("colapsa saltos de línea y quita $ en línea (romperían el parser)", () => {
    expect(wrapEquation("a\n + b", "inline")).toBe("$a + b$");
    expect(wrapEquation("a $ b", "inline")).toBe("$a  b$");
  });
});

describe("findEquationAtCaret", () => {
  it("detecta una ecuación en línea bajo el cursor", () => {
    const text = "antes $x^2$ después";
    expect(findEquationAtCaret(text, 8)).toMatchObject({
      mode: "inline",
      latex: "x^2",
      start: 6,
      end: 11,
    });
    expect(findEquationAtCaret(text, 0)).toBeNull();
  });

  it("detecta una ecuación en bloque aunque ocupe varias líneas", () => {
    const text = "intro\n$$\na+b\n$$\nfin";
    expect(findEquationAtCaret(text, 12)).toMatchObject({
      mode: "block",
      latex: "a+b",
    });
  });

  it("no confunde $ escapados ni delimitadores dobles", () => {
    expect(findEquationAtCaret("precio \\$5$x$", 11)).toMatchObject({ latex: "x" });
    expect(findEquationAtCaret("$$a$$", 3)).toMatchObject({ mode: "block" });
  });
});

describe("insertEquationText", () => {
  it("reemplaza un rango existente (modo edición)", () => {
    const text = "antes $x$ después";
    const result = insertEquationText(text, 6, 9, "y+1", "inline");
    expect(result.text).toBe("antes $y+1$ después");
    expect(result.caret).toBe(11);
  });

  it("separa el bloque con saltos de línea si el cursor está a media línea", () => {
    const result = insertEquationText("hola mundo", 5, 5, "x", "block");
    expect(result.text).toBe("hola \n$$\nx\n$$\nmundo");
  });

  it("no duplica saltos si ya está en líneas propias", () => {
    const result = insertEquationText("a\n\nb", 2, 2, "x", "block");
    expect(result.text).toBe("a\n$$\nx\n$$\nb");
  });
});

describe("ida y vuelta con el render de la app", () => {
  it("el texto insertado produce KaTeX sin error", () => {
    for (const mode of ["inline", "block"] as const) {
      const html = renderMarkdownToHtml(wrapEquation("\frac{a}{b}", mode));
      expect(html).toContain("katex");
      expect(html).not.toContain("katex-error");
    }
  });
});

describe("límites de findEquationAtCaret", () => {
  it("el cursor justo antes o después de los delimitadores no cuenta como dentro", () => {
    const text = "a $x$ b";
    expect(findEquationAtCaret(text, 2)).toBeNull(); // antes de $
    expect(findEquationAtCaret(text, 5)).toBeNull(); // después de $
    expect(findEquationAtCaret(text, 3)).toMatchObject({ latex: "x" }); // dentro
  });
});

describe("tamaño de las fracciones en línea", () => {
  it("fuerza estilo display para que no se reduzcan", () => {
    expect(wrapEquation("\\frac{x}{2}", "inline")).toBe("$\\displaystyle \\frac{x}{2}$");
    // No duplica el prefijo si ya está.
    expect(wrapEquation("\\displaystyle \\frac{x}{2}", "inline")).toBe("$\\displaystyle \\frac{x}{2}$");
    // El bloque ya usa displayMode.
    expect(wrapEquation("\\frac{x}{2}", "block")).toBe("$$\n\\frac{x}{2}\n$$");
  });
});

describe("ecuaciones contiguas", () => {
  it("separa con un espacio dos ecuaciones en línea pegadas", () => {
    expect(insertEquationText("$a$ texto", 3, 3, "b", "inline").text).toBe("$a$ $b$ texto");
    expect(insertEquationText("$a$", 0, 0, "b", "inline").text).toBe("$b$ $a$");
  });
});

describe("fórmulas abiertas o inválidas", () => {
  it("no rompen el render", () => {
    // Delimitador sin cerrar: queda como texto literal.
    expect(renderMarkdownToHtml("$x+1")).toContain("$");
    expect(renderMarkdownToHtml("$$ sin cierre")).toContain("$");
    // Contenido inválido entre delimitadores cerrados: el fallo queda contenido
    // (KaTeX con throwOnError:false), nunca lanza.
    const invalid = "$" + String.fromCharCode(92) + "frac{a}$";
    expect(() => renderMarkdownToHtml(invalid)).not.toThrow();
  });
});
