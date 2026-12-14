#!/usr/bin/env node
/**
 * check-doc-drift.mjs — detecta desvío entre el código y la documentación
 * técnica de SinNotas (índice Estructure + skills).
 *
 * Dos comprobaciones:
 *   1. docs → código: todo símbolo/ruta/selector/clave citado en el índice o
 *      en una skill debe existir en el código (salvo referencias históricas).
 *   2. código → docs: los archivos de código cambiados desde el último commit
 *      que tocó la documentación deben aparecer citados en ella.
 *
 * Uso:
 *   node scripts/check-doc-drift.mjs
 *   node scripts/check-doc-drift.mjs --quiet
 *
 * Salida: 0 si no hay desvío, 1 si hay referencias rotas o código sin documentar.
 * No modifica archivos: solo reporta, para que el agente actualice la doc en el
 * mismo cambio. Ver .agents/skills/mantenimiento-skills/references/SINCRONIZACION.md
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// `URL.pathname` en Windows devuelve «/C:/…» y path.resolve lo duplica
// («C:\C:\…»). fileURLToPath da la ruta nativa correcta.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const QUIET = process.argv.includes("--quiet");
const DOCS = [
  ".agents/skills/estructure/references/Estructure.md",
  ...readdirSync(path.join(ROOT, ".agents/skills"))
    .filter((id) => existsSync(path.join(ROOT, ".agents/skills", id, "SKILL.md")))
    .map((id) => `.agents/skills/${id}/SKILL.md`),
];
const CODE_DIRS = ["src", "src-tauri/src"];
const CODE_EXTRA = ["index.html", "package.json", "vite.config.ts"];

// Referencias intencionalmente ausentes: se documentan como «ya no existe»,
// «obsoleto», «legacy» o se citan para decir que NO se usan.
const HISTORICAL = new Set([
  "[fase7]",
  "buildReviewHeatmapSnake",
  "material-aero.css",
  "theme-lino.css",
  "theme-dracula.css",
  "data-visual",
  "docs/Estructure.md",
  "playwright-cli",
  "sinnotas-visual",
  "image-block-failed",
  "heatmap-cell",
  "index.html",
  // Eliminados en FASE 5 (átomo de progreso).
  // Eliminado en FASE 4 (sin espejo mensual).
  "mirrorMonthly",
  "periodic-elements.ts",
  "periodic-elements.test.ts",
  // Eliminados en la limpieza de código muerto (fase 3).
  "all-pages-filters.ts",
  "all-pages-filters.test.ts",
  "#image-occlusion-viewport",
  ".is-review-occlusion",
  ".agents",
  "ruta/archivo.ts",
  // Documentación externa citada por las skills, no archivos del repo.
  "09-seguridad.md",
  "10-seguridad-cerrada.md",
]);

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const codeFiles = [
  ...CODE_DIRS.flatMap((d) => walk(path.join(ROOT, d))),
  ...CODE_EXTRA.map((f) => path.join(ROOT, f)).filter(existsSync),
];
// Para resolver rutas citadas en las skills (tauri.conf.json, capabilities/…).
const allFiles = walk(ROOT).filter(
  (f) => !/(^|[\\/])(?:node_modules|\.git|target|dist)([\\/]|$)/.test(f)
);
const codeText = new Map(
  codeFiles.map((f) => [f, readFileSync(f, "utf8")])
);
const allCode = [...codeText.values()].join("\n");

function hasWord(word) {
  if (!word) return true;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`).test(allCode);
}

function hasLiteral(text) {
  return allCode.includes(text);
}

function resolvePath(token, doc) {
  let clean = token.replace(/[`"()]/g, "").trim();
  if (clean.startsWith("~/")) {
    clean = path.join(process.env.HOME || process.env.USERPROFILE || "", clean.slice(2));
    return existsSync(clean);
  }
  const candidates = [
    path.join(ROOT, clean),
    path.join(ROOT, path.dirname(doc), clean),
  ];
  // `references/Estructure.md` se cita desde varias skills pero vive en una sola.
  if (clean.endsWith("references/Estructure.md")) {
    candidates.push(path.join(ROOT, ".agents/skills/estructure/references/Estructure.md"));
  }
  if (candidates.some(existsSync)) return true;
  const base = path.basename(clean);
  return (
    allFiles.some((f) => path.basename(f) === base) ||
    codeFiles.some((f) => path.basename(f) === base) ||
    hasLiteral(base)
  );
}

// Extrae tokens entre backticks. Devuelve {token, line}.
function tokensFrom(doc) {
  const lines = readFileSync(path.join(ROOT, doc), "utf8").split(/\r?\n/);
  const found = [];
  lines.forEach((line, i) => {
    for (const match of line.matchAll(/`([^`]+)`/g)) {
      found.push({ token: match[1].trim(), line: i + 1 });
    }
  });
  return found;
}

function checkDocReferences() {
  const missing = [];
  for (const doc of DOCS) {
    for (const { token, line } of tokensFrom(doc)) {
      if (!token || HISTORICAL.has(token)) continue;
      // Ignorar comandos de shell, plantillas con <id>, globs y prosa entre backticks.
      if (/[\s{}|><=*]/.test(token) && !/^(?:sinnotas-|data-|body\.|\.|#|\[)/.test(token)) continue;
      if (/^(?:bash|js|ts|rust|json|markdown|html|css)$/.test(token)) continue;
      if (/^https?:/.test(token)) continue;

      let ok = true;
      if (/^sinnotas-[\w-]+$/.test(token)) ok = hasLiteral(token);
      else if (/^\[[a-zA-Z][\w-]*\]$/.test(token)) ok = hasLiteral(token);
      else if (/^[.#][\w-]+$/.test(token)) ok = hasWord(token.slice(1));
      else if (/[\w-]+\.(?:ts|rs|css|json|html|md|toml|bin|log)$/.test(token)) {
        // `console.log` es un método de JS, no una ruta.
        if (token === "console.log") continue;
        ok = resolvePath(token, doc);
      } else {
        const symbols = token
          .split(/[.()→\s,]/)
          .map((p) => p.replace(/[`'"*]/g, ""))
          .filter((p) => /^[A-Za-z_$][\w$]*$/.test(p) && p.length > 2);
        // Solo comprobar el identificador principal; ignorar modificadores.
        const main = symbols.find((s) => !["true", "false", "null", "const", "let", "var", "this", "async", "await"]);
        ok = main ? hasWord(main) : true;
      }
      if (!ok) missing.push(`${doc}:${line}: ${token}`);
    }
  }
  return missing;
}

function lastDocCommit() {
  try {
    return execFileSync("git", ["log", "-1", "--format=%H", "--", ".agents/skills"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    return "";
  }
}

const IGNORE_SYMBOLS = new Set([
  "constructor", "mount", "render", "get", "set", "has", "add", "run", "load", "save",
  "constructor", "callback", "handler", "update", "reset", "clear", "close", "open",
  // Helper interno de layout, no superficie documentable.
  "applyLayout",
]);

function addedSymbolsFromDiff(base) {
  const diff = execFileSync("git", ["diff", "-U0", base, "--", "src", "src-tauri"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  const found = new Set();
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ b/")) { file = line.slice(6); continue; }
    if (!line.startsWith("+") || line.startsWith("+++")) continue;
    const body = line.slice(1);
    for (const m of body.matchAll(/export\s+(?:async\s+)?(?:function|class|const|let|var|interface|type|enum)\s+([A-Za-z_$][\w$]*)/g)) {
      found.add(`${file}: ${m[1]}`);
    }
    // Métodos de clase: solo operaciones de superficie (render/abrir/guardar…),
    // no helpers internos de layout ni getters triviales.
    for (const m of body.matchAll(/^\s*(?:private|public|protected)\s+(?:async\s+)?([A-Za-z_$][\w$]{9,})\s*\(/g)) {
      const name = m[1];
      if (/^(?:render|open|close|save|create|resolve|append|apply|find|load|sync|refresh|compute|build|rate|reveal|scan|hydrate|mount|select)/.test(name)) {
        found.add(`${file}: ${name}`);
      }
    }
    for (const m of body.matchAll(/\bpub\s+(?:async\s+)?fn\s+([a-z_][\w]{3,})/g)) {
      found.add(`${file}: ${m[1]}`);
    }
  }
  return [...found].map((entry) => ({ entry, name: entry.split(": ")[1] }))
    .filter(({ name }) => !IGNORE_SYMBOLS.has(name));
}

function checkCodeChanges() {
  const base = lastDocCommit();
  if (!base) return [];
  let changed;
  try {
    // Comparar el árbol de trabajo (incluye cambios sin commitear) contra el
    // último commit que actualizó la documentación.
    changed = execFileSync("git", ["diff", "--name-only", base, "--", "src", "src-tauri"], {
      cwd: ROOT,
      encoding: "utf8",
    }).trim();
  } catch {
    return [];
  }
  if (!changed) return [];
  const docsText = DOCS.map((d) => readFileSync(path.join(ROOT, d), "utf8")).join("\n");
  const issues = changed
    .split("\n")
    .filter(Boolean)
    // Los artefactos generados no se documentan.
    .filter((f) => !/(^|[\\/])(?:gen|target|dist|node_modules)([\\/]|$)/.test(f))
    .filter((f) => {
      const baseName = path.basename(f).replace(/\.(ts|rs|css|html)$/, "");
      return !docsText.includes(path.basename(f)) && !docsText.includes(baseName);
    })
    .map((f) => `código cambiado sin citar en docs: ${f}`);
  let symbols = [];
  try {
    symbols = addedSymbolsFromDiff(base);
  } catch {
    // Si el diff es enorme o git falla, seguimos solo con la comprobación de archivos.
  }
  for (const { entry, name } of symbols) {
    if (!docsText.includes(name)) issues.push(`símbolo nuevo sin documentar: ${entry}`);
  }
  return issues;
}

const staleRefs = checkDocReferences();
const staleCode = checkCodeChanges();

if (!QUIET || staleRefs.length || staleCode.length) {
  if (staleRefs.length) {
    console.log(`Referencias en docs que ya no existen (${staleRefs.length}):`);
    for (const m of staleRefs) console.log(`  - ${m}`);
  }
  if (staleCode.length) {
    console.log(`Código cambiado desde la última actualización de docs (${staleCode.length}):`);
    for (const m of staleCode) console.log(`  - ${m}`);
  }
  if (!staleRefs.length && !staleCode.length) console.log("Sin desvío: índice y skills coinciden con el código.");
}

process.exit(staleRefs.length || staleCode.length ? 1 : 0);
