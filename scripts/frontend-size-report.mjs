#!/usr/bin/env node
/**
 * Informe de tamaño del frontend para las fases de consolidación.
 *
 * Uso:
 *   node scripts/frontend-size-report.mjs          # Markdown por consola
 *   node scripts/frontend-size-report.mjs --json   # JSON para comparar fases
 *
 * Mide:
 * - líneas por módulo TypeScript de `src/` (los más grandes primero);
 * - salud aproximada de la cascada de `src/style.css`: líneas, reglas,
 *   `!important` y selectores repetidos.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const asJson = process.argv.includes("--json");

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) files.push(...walk(path));
    else if (entry.endsWith(".ts")) files.push(path);
  }
  return files;
}

const modules = walk(join(root, "src"))
  .map((path) => ({
    path: relative(root, path).replace(/\\/g, "/"),
    lines: readFileSync(path, "utf8").split(/\r?\n/).length,
  }))
  .sort((left, right) => right.lines - left.lines);

const cssPath = join(root, "src", "style.css");
const css = readFileSync(cssPath, "utf8");
const cssLines = css.split(/\r?\n/).length;
const important = (css.match(/!important/g) || []).length;
const ruleCount = (css.match(/\{/g) || []).length;

// Selectores repetidos (aproximado): texto antes de cada `{`, sin at-rules,
// separado por comas y normalizado.
const selectorCounts = new Map();
for (const match of css.matchAll(/(^|\})\s*([^{}@]+?)\s*\{/g)) {
  for (const part of match[2].split(",")) {
    const selector = part.replace(/\s+/g, " ").trim();
    if (!selector || selector.startsWith("@")) continue;
    selectorCounts.set(selector, (selectorCounts.get(selector) || 0) + 1);
  }
}
const repeated = [...selectorCounts]
  .filter(([, count]) => count > 1)
  .sort((left, right) => right[1] - left[1])
  .slice(0, 15);

const report = {
  typescript: { files: modules.length, total: modules.reduce((sum, m) => sum + m.lines, 0), modules },
  css: { lines: cssLines, rules: ruleCount, important, repeated },
};

if (asJson) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  const out = [];
  out.push("# Informe de tamaño");
  out.push("");
  out.push(`## TypeScript (${report.typescript.files} archivos, ${report.typescript.total} líneas)`);
  out.push("");
  for (const module of modules.slice(0, 15)) out.push(`- ${module.lines.toString().padStart(6)}  ${module.path}`);
  out.push("");
  out.push("## CSS (`src/style.css`)");
  out.push("");
  out.push(`- líneas: ${cssLines}`);
  out.push(`- reglas: ${ruleCount}`);
  out.push(`- \`!important\`: ${important}`);
  out.push(`- selectores repetidos: ${repeated.length ? "" : "ninguno"}`);
  for (const [selector, count] of repeated) out.push(`  - ${count}× \`${selector.slice(0, 100)}\``);
  process.stdout.write(`${out.join("\n")}\n`);
}
