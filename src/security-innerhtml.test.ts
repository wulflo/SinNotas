import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regla estática equivalente a un lint de seguridad: el proyecto no tiene
 * ESLint, así que se comprueba en el test que ningún `innerHTML` dinámico se
 * asigne sin pasar por un render saneado.
 */
const SANITIZERS = [
  "sanitizeHtml(",
  "renderMarkdownToHtml(",
  "renderInlineToSafeHtml(",
  "renderBacklinkSnippetHtml(",
  "renderMathToHtml(", // KaTeX con `trust:false`, documentado en editor/math.ts
];

// Literales y constantes de confianza: SVG propios, iconos y estados booleanos.
const TRUSTED = [
  "maximized",
  "pageIcon",
  "paths",
  "JOURNAL_SVG",
  "PAGE_SVG",
  "OUTGOING_SVG",
  "SIDEBAR_",
  "MOBILE_ICONS.", // SVG propios de la superficie Mobile, sin datos del usuario
  "OMNIBAR_ICONS[", // SVG propios del omnibar, sin datos del usuario
  "EXPLORER_MENU_ICONS[", // SVG propios del menú del explorador
  "STATUS_ICONS[", // SVG propios de iconos de estado
  "this.template()", // markup propio de confianza; valores dinámicos escapados con escapeHtml
];

function sourceFiles(directory: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...sourceFiles(path));
    else if (path.endsWith(".ts") && !path.endsWith(".test.ts")) result.push(path);
  }
  return result;
}

describe("seguridad de innerHTML", () => {
  it("solo asigna HTML saneado o constantes de confianza", () => {
    const violations: string[] = [];
    for (const file of sourceFiles(join(process.cwd(), "src"))) {
      readFileSync(file, "utf8")
        .split(/\r?\n/)
        .forEach((line, index) => {
          const match = line.match(/\.innerHTML\s*=\s*([^;]+)/);
          if (!match) return;
          const expression = match[1].trim();
          const safe =
            /^["'`]/.test(expression) ||
            SANITIZERS.some((sanitizer) => expression.includes(sanitizer)) ||
            TRUSTED.some((trusted) => expression.includes(trusted));
          if (!safe) violations.push(`${file}:${index + 1} -> ${expression}`);
        });

    // Otros sinks XSS además de innerHTML (no hay insertAdjacentHTML/outerHTML hoy;
    // el test evita regresiones; document.write sólo en print escapado).
    const source = readFileSync(file, "utf8");
    if (/\.insertAdjacentHTML\s*\(/.test(source)) violations.push(`${file} -> insertAdjacentHTML`);
    if (/\.outerHTML\s*=/.test(source)) violations.push(`${file} -> outerHTML=`);
    if (/\.setHTMLUnsafe\s*\(/.test(source)) violations.push(`${file} -> setHTMLUnsafe`);
    }
    expect(violations).toEqual([]);
  });
});
