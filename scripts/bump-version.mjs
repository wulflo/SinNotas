#!/usr/bin/env node
/**
 * bump-version.mjs — sube la versión en todas las fuentes de release.
 *
 * Uso:
 *   npm run release:bump -- 0.8.4
 *
 * Actualiza: package.json + package-lock.json (npm version), tauri.conf.json,
 * Cargo.toml, Cargo.lock (entrada sin-notas), snapcraft.yaml y metainfo de
 * Flatpak (vía sync-packaging-version), badges de los README, docs/SinNotas.md,
 * CONTRIBUTING.md, Estructure.md y una sección vacía del CHANGELOG.
 *
 * No commitea ni taggea: revisa el diff y publica a mano.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { syncPackagingVersion } from "./sync-packaging-version.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Escapa todos los metacaracteres para construir un RegExp desde texto. */
const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("Uso: npm run release:bump -- X.Y.Z");
  process.exit(1);
}
if (
  (() => {
    try {
      return Boolean(execSync(`git tag -l v${version}`, {
        cwd: ROOT,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim());
    } catch {
      return false; // Fuera de un repo git (pruebas del script).
    }
  })()
) {
  console.error(`El tag v${version} ya existe.`);
  process.exit(1);
}

const read = (relative) => readFileSync(path.join(ROOT, relative), "utf8");
const write = (relative, text) => writeFileSync(path.join(ROOT, relative), text);
const previous = JSON.parse(read("package.json")).version;
let failed = false;
const replaceIn = (relative, pattern, replacement) => {
  const before = read(relative);
  const after = before.replace(pattern, replacement);
  if (after === before) {
    console.error(`Sin cambio en ${relative}: revisa el patrón ${pattern}.`);
    failed = true;
    return;
  }
  write(relative, after);
};

// 1) package.json + package-lock.json (npm mantiene el lock).
execSync(`npm version ${version} --no-git-tag-version`, { cwd: ROOT, stdio: "inherit" });

// 2) Fuentes que el tag debe igualar.
replaceIn("src-tauri/tauri.conf.json", /("version":\s*")[^"]+(")/, `$1${version}$2`);
replaceIn("src-tauri/Cargo.toml", /^version = "[^"]+"/m, `version = "${version}"`);
replaceIn(
  "src-tauri/Cargo.lock",
  /(name = "sin-notas"\r?\nversion = ")[^"]+(")/,
  `$1${version}$2`
);

// 3) Empaquetado derivado (snap + Flatpak).
const packaged = syncPackagingVersion();

// 4.1) README: badges, títulos de novedades y enlaces de release.
for (const readme of ["README.md", "README.es.md"]) {
  replaceIn(readme, new RegExp(`releases/tag/v${escapeRegExp(previous)}`, "g"), `releases/tag/v${version}`);
  replaceIn(readme, new RegExp(`version-${escapeRegExp(previous)}-`, "g"), `version-${version}-`);
  replaceIn(readme, new RegExp(`(Version|Versión) ${escapeRegExp(previous)}`, "g"), `$1 ${version}`);
  replaceIn(readme, new RegExp(`(New in|Novedades en) ${escapeRegExp(previous)}:`, "g"), `$1 ${version}:`);
}

// 4.2) docs/SinNotas.md: cabecera, snippet de publicación y datos Android.
const versionCode =
  Number(version.split(".")[0]) * 1_000_000 +
  Number(version.split(".")[1]) * 1000 +
  Number(version.split(".")[2]);
replaceIn("docs/SinNotas.md", /\*\*Versión:\*\* [\d.]+/, `**Versión:** ${version}`);
replaceIn("docs/SinNotas.md", new RegExp(`Para publicar la \`${escapeRegExp(previous)}\``), `Para publicar la \`${version}\``);
replaceIn("docs/SinNotas.md", new RegExp(`chore: release v${escapeRegExp(previous)}`, "g"), `chore: release v${version}`);
replaceIn("docs/SinNotas.md", new RegExp(`-a v${escapeRegExp(previous)} -m "v${escapeRegExp(previous)}"`, "g"), `-a v${version} -m "v${version}"`);
replaceIn("docs/SinNotas.md", new RegExp(`origin v${escapeRegExp(previous)}`, "g"), `origin v${version}`);
replaceIn(
  "docs/SinNotas.md",
  /- Última release publicada: `[\d.]+` \(`versionCode \d+`\)/,
  `- Última release publicada: \`${version}\` (\`versionCode ${versionCode}\`)`
);

// 4.3) Otras citas de la versión actual.
replaceIn("CONTRIBUTING.md", /current release is \*\*v[\d.]+\*\*/, `current release is **v${version}**`);
replaceIn(
  ".agents/skills/estructure/references/Estructure.md",
  /Versión del código indexada:\*\* [\d.]+/,
  `Versión del código indexada:** ${version}`
);

// 4.4) Sección vacía del CHANGELOG.
const changelog = read("CHANGELOG.md");
if (!changelog.includes(`## [${version}]`)) {
  const today = new Date().toISOString().slice(0, 10);
  write(
    "CHANGELOG.md",
    changelog.replace(/(## \[Unreleased\][ \t]*\r?\n)/, `$1\n## [${version}] - ${today}\n\n`)
  );
}

console.log(`\nVersión ${previous} → ${version}`);
console.log(`Empaquetado: ${packaged.changed.length ? packaged.changed.join(", ") : "ya sincronizado"}`);
if (failed) {
  console.error("\nAlguna fuente no se pudo actualizar: revisa los mensajes anteriores.");
  process.exit(1);
}
console.log("\nPendiente a mano:");
console.log("  1. Escribe la entrada del CHANGELOG y las novedades del README.");
console.log("  2. npm test && npm run build && (cd src-tauri && cargo test --locked)");
console.log("  3. git add -A && git commit -m \"chore: release v" + version + "\"");
console.log("  4. git tag -a v" + version + " -m \"v" + version + "\" && git push origin master && git push origin v" + version);
