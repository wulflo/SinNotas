import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regla estática del lector PDF: ningún mensaje visible de `setStatus()` puede
 * ser un literal en español; la parte fija tiene que pasar por `translate()`.
 * Se parsean paréntesis balanceados para no confundir `translate("…")` con el
 * argumento de `setStatus`, y se ignoran los `""` que solo limpian el estado.
 */
const source = readFileSync(
  fileURLToPath(new URL("./pdf-view.ts", import.meta.url)),
  "utf8"
);

function matchingClose(text: string, openIndex: number): number {
  let depth = 0;
  for (let i = openIndex; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function withoutTranslate(argument: string): string {
  let result = argument;
  let index = 0;
  while ((index = result.indexOf("translate(", index)) !== -1) {
    const close = matchingClose(result, index + "translate".length);
    if (close === -1) break;
    result = result.slice(0, index) + " ".repeat(close + 1 - index) + result.slice(close + 1);
  }
  return result;
}

function statusArguments(text: string): { line: number; argument: string }[] {
  const found: { line: number; argument: string }[] = [];
  let index = 0;
  while ((index = text.indexOf("setStatus(", index)) !== -1) {
    const start = index + "setStatus(".length;
    const close = matchingClose(text, start - 1);
    if (close === -1) break;
    found.push({ line: text.slice(0, start).split("\n").length, argument: text.slice(start, close) });
    index = close + 1;
  }
  return found;
}

function rawLiterals(text: string): string[] {
  return statusArguments(text)
    .map(({ line, argument }) => {
      const literals = [...withoutTranslate(argument).matchAll(/"([^"\\]*)"|`([^`]*)`/g)]
        .map((match) => (match[2] ?? match[1]).replace(/\$\{[^}]*\}/g, ""))
        .filter((value) => /[\p{L}]/u.test(value));
      return literals.length ? `${line}: ${literals.join(" | ")}` : null;
    })
    .filter((entry): entry is string => entry !== null);
}

describe("i18n de los estados del lector PDF", () => {
  it("pasa toda cadena visible por translate(), separando el dato del mensaje fijo", () => {
    expect(statusArguments(source).length).toBeGreaterThan(25);
    expect(rawLiterals(source)).toEqual([]);
  });

  it("detecta un literal español sin envolver y no confunde translate ni el dato", () => {
    expect(rawLiterals('this.setStatus("No se pudo leer el PDF");')).toEqual([
      "1: No se pudo leer el PDF",
    ]);
    expect(
      rawLiterals('this.setStatus(`${translate("No se pudo leer el PDF")}: ${errorMessage(error)}`);')
    ).toEqual([]);
  });
});
