/**
 * Parser LaTeX → modelo gráfico (bidireccional con `serializeEquation`).
 *
 * Reconoce las estructuras que maneja el editor (fracciones, índices,
 * raíces, delimitadores, entornos matriciales, acentos, operadores con
 * límites) y deja el resto como símbolos opacos que conservan su texto.
 * El objetivo no es preservar el formato byte a byte, sino poder seguir
 * editando gráficamente algo escrito en LaTeX y viceversa.
 */
import {
  createEquationSlot,
  equationSymbol,
  equationTemplateItem,
  type EquationItem,
  type EquationSlot,
  type EquationState,
} from "./equation-model";

export interface ParsedEquation {
  state: EquationState;
  /** false si había llaves sin cerrar o un cierre inesperado. */
  complete: boolean;
}

const ACCENTS = new Set([
  "\\vec", "\\hat", "\\bar", "\\dot", "\\ddot", "\\tilde", "\\overline",
  "\\underline", "\\overbrace", "\\underbrace", "\\widehat",
]);

const FRACTIONS = new Set(["\\frac", "\\dfrac", "\\tfrac"]);

const ENVIRONMENTS = new Set([
  "matrix", "pmatrix", "bmatrix", "vmatrix", "cases", "array",
]);

const DELIMITERS: Record<string, string> = {
  "(": ")",
  "[": "]",
  "\\{": "\\}",
  "|": "|",
  "\\|": "\\|",
  "\\langle": "\\rangle",
};

class Parser {
  private index = 0;
  private balanced = true;

  constructor(private readonly text: string) {}

  get complete(): boolean {
    return this.balanced;
  }

  private peek(): string {
    return this.text[this.index] ?? "";
  }

  private startsWith(value: string): boolean {
    return this.text.startsWith(value, this.index);
  }

  private skipSpaces(): void {
    while (/\s/.test(this.peek()) && this.peek()) this.index += 1;
  }

  /** Lee una secuencia hasta `stop` (no consume el delimitador de parada). */
  parseSequence(stop: (chr: string) => boolean, endCommand?: string): EquationSlot {
    const slot = createEquationSlot();
    for (;;) {
      this.skipSpaces();
      if (this.index >= this.text.length) return slot;
      if (endCommand && this.startsWith(endCommand)) return slot;
      const chr = this.peek();
      if (chr && stop(chr)) return slot;
      const nextIndex = this.index;
      const atom = this.parseAtom();
      if (atom) slot.items.push(atom);
      // El script (`^`, `_`) se aplica al último ítem de la secuencia.
      this.parseScripts(slot);
      if (this.index === nextIndex) {
        // Nada consumido: evita bucle y conserva el carácter como símbolo.
        slot.items.push(equationSymbol(chr));
        this.index += 1;
      }
    }
  }

  private parseScripts(slot: EquationSlot): void {
    for (;;) {
      this.skipSpaces();
      const chr = this.peek();
      if (chr !== "^" && chr !== "_") return;
      this.index += 1;
      const argument = this.parseArgument();
      const base = slot.items.pop();
      const baseSlot = createEquationSlot();
      if (base) baseSlot.items.push(base);
      const existing = baseSlot.items[0];
      // `x_a^b` se combina en una sola plantilla para no anidar índices.
      if (
        existing?.kind === "template" &&
        ((existing.template === "#1_{#2}" && chr === "^") ||
          (existing.template === "#1^{#2}" && chr === "_"))
      ) {
        const sub = existing.template === "#1_{#2}" ? existing.slots[1] : argument;
        const sup = existing.template === "#1^{#2}" ? existing.slots[1] : argument;
        slot.items.push(
          equationTemplateItem("#1_{#2}^{#3}", [existing.slots[0], sub, sup])
        );
        continue;
      }
      slot.items.push(
        equationTemplateItem(chr === "^" ? "#1^{#2}" : "#1_{#2}", [baseSlot, argument])
      );
    }
  }

  /** Argumento de un comando: grupo `{…}` o un único átomo. */
  private parseArgument(): EquationSlot {
    this.skipSpaces();
    if (this.peek() === "{") {
      this.index += 1;
      const inner = this.parseSequence((chr) => chr === "}");
      if (this.peek() === "}") this.index += 1;
      else this.balanced = false;
      return inner;
    }
    const atom = this.parseAtom();
    const slot = createEquationSlot();
    if (atom) slot.items.push(atom);
    return slot;
  }

  private readCommand(): string {
    const match = /^\\[a-zA-Z]+/.exec(this.text.slice(this.index));
    if (match) {
      this.index += match[0].length;
      return match[0];
    }
    // Comando de un carácter: \{, \}, \|, \\, \&, \%
    const char = this.text.slice(this.index, this.index + 2);
    this.index += 2;
    return char;
  }

  /** `\left( … \right)` con delimitadores autoajustables. */
  private parseLeftRight(): EquationItem {
    this.index += "\\left".length;
    this.skipSpaces();
    const open = this.peek() === "\\" ? this.readCommand() : this.text[this.index++];
    const close = DELIMITERS[open] ?? ")";
    const inner = this.parseSequence(() => false, "\\right");
    if (this.startsWith("\\right")) {
      this.index += "\\right".length;
      this.skipSpaces();
      if (this.peek() === "\\") this.readCommand();
      else this.index += 1;
    } else {
      this.balanced = false;
    }
    return equationTemplateItem(
      `\\left${open}#1\\right${close === ")" ? ")" : close}`,
      [inner]
    );
  }

  private parseEnvironment(): EquationItem | null {
    const match = /^\\begin\{([a-zA-Z*]+)\}/.exec(this.text.slice(this.index));
    if (!match) return null;
    const environment = match[1];
    if (!ENVIRONMENTS.has(environment)) return null;
    this.index += match[0].length;
    let columnSpec = "";
    if (environment === "array") {
      const spec = /^\s*\{([^}]*)\}/.exec(this.text.slice(this.index));
      if (spec) {
        columnSpec = spec[1];
        this.index += spec[0].length;
      }
    }
    const endCommand = `\\end{${environment}}`;
    const rows: EquationSlot[][] = [[]];
    for (;;) {
      this.skipSpaces();
      if (this.startsWith(endCommand)) {
        this.index += endCommand.length;
        break;
      }
      if (this.startsWith("\\\\")) {
        this.index += 2;
        rows.push([]);
        continue;
      }
      if (this.peek() === "&") {
        this.index += 1;
        rows[rows.length - 1].push(createEquationSlot());
        continue;
      }
      if (this.index >= this.text.length) {
        this.balanced = false;
        break;
      }
      const cell =
        rows[rows.length - 1][rows[rows.length - 1].length - 1] ??
        (rows[rows.length - 1].push(createEquationSlot()), rows[rows.length - 1][rows[rows.length - 1].length - 1]);
      const before = this.index;
      const atom = this.parseAtom();
      if (atom) cell.items.push(atom);
      this.parseScripts(cell);
      if (this.index === before) {
        cell.items.push(equationSymbol(this.peek()));
        this.index += 1;
      }
    }
    // Celdas vacías al final de una fila no se emiten.
    const clean = rows
      .map((row) => row.filter((cell) => cell !== undefined))
      .filter((row) => row.length > 0);
    const slots: EquationSlot[] = [];
    let template = `\\begin{${environment}}`;
    if (columnSpec) template += `{${columnSpec}}`;
    clean.forEach((row, rowIndex) => {
      row.forEach((cell, cellIndex) => {
        template += `${cellIndex > 0 ? " & " : ""}#${slots.length + 1}`;
        slots.push(cell);
      });
      if (rowIndex < clean.length - 1) template += "\\\\";
    });
    template += `\\end{${environment}}`;
    return equationTemplateItem(template, slots);
  }

  private parseAtom(): EquationItem | null {
    this.skipSpaces();
    if (this.index >= this.text.length) return null;
    const chr = this.peek();

    if (chr === "{") {
      this.index += 1;
      const slot = this.parseSequence((c) => c === "}");
      if (this.peek() === "}") this.index += 1;
      else this.balanced = false;
      return slot.items.length === 1
        ? slot.items[0]
        : equationTemplateItem("#1", [slot]);
    }

    if (this.startsWith("\\left")) return this.parseLeftRight();

    if (this.startsWith("\\begin")) {
      const environment = this.parseEnvironment();
      return environment ?? equationSymbol(this.readCommand());
    }

    if (chr === "\\") {
      const command = this.readCommand();
      if (FRACTIONS.has(command)) {
        const numerator = this.parseArgument();
        const denominator = this.parseArgument();
        return equationTemplateItem("\\frac{#1}{#2}", [numerator, denominator]);
      }
      if (command === "\\sqrt") {
        this.skipSpaces();
        let degree: EquationSlot | null = null;
        if (this.peek() === "[") {
          this.index += 1;
          degree = this.parseSequence((c) => c === "]");
          if (this.peek() === "]") this.index += 1;
        }
        const radicand = this.parseArgument();
        return degree
          ? equationTemplateItem("\\sqrt[#1]{#2}", [degree, radicand])
          : equationTemplateItem("\\sqrt{#1}", [radicand]);
      }
      if (command === "\\binom") {
        return equationTemplateItem("\\binom{#1}{#2}", [
          this.parseArgument(),
          this.parseArgument(),
        ]);
      }
      if (ACCENTS.has(command)) {
        return equationTemplateItem(`${command}{#1}`, [this.parseArgument()]);
      }
      // Comando desconocido: conserva su grupo para no perder contenido.
      let raw = command;
      this.skipSpaces();
      if (this.peek() === "{") {
        const groupStart = this.index;
        let depth = 0;
        for (; this.index < this.text.length; this.index += 1) {
          if (this.text[this.index] === "{") depth += 1;
          else if (this.text[this.index] === "}") {
            depth -= 1;
            if (depth === 0) {
              this.index += 1;
              break;
            }
          }
        }
        raw += this.text.slice(groupStart, this.index);
      }
      return equationSymbol(raw);
    }

    if (/\s/.test(chr)) {
      this.index += 1;
      return null;
    }

    this.index += 1;
    return equationSymbol(chr);
  }
}

/** Convierte LaTeX en el modelo gráfico (mejor esfuerzo, sin perder texto). */
/**
 * `\square` es la marca de hueco vacío que usa la serialización: al parsear no
 * debe quedar como símbolo, o al partir un hueco aparecería una casilla de más.
 */
function stripEmptySlotMarkers(slot: EquationSlot): void {
  slot.items = slot.items.filter(
    (item) => !(item.kind === "symbol" && item.latex.replace(/\\/g, "") === "square")
  );
  for (const item of slot.items) {
    if (item.kind === "template") item.slots.forEach(stripEmptySlotMarkers);
  }
}

export function parseEquationLatex(latex: string): ParsedEquation {
  const parser = new Parser(latex.trim());
  const root = parser.parseSequence(() => false);
  stripEmptySlotMarkers(root);
  return {
    state: { root, activeSlotId: root.id },
    complete: parser.complete,
  };
}
