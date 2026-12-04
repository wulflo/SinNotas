#!/usr/bin/env node
/**
 * check-seed-image-asset.mjs — comprueba que el build de Desktop usa la URL
 * de la imagen semilla reescrita por Vite (con hash), no la ruta literal que
 * `new URL(..., import.meta.url)` dejaba en el bundle y devolvía 404.
 *
 * Uso: node scripts/check-seed-image-asset.mjs   (tras `npm run build`)
 * Salida: 0 si el build es correcto, 1 si hay un bundle con la ruta literal
 * o si falta el PNG con hash. No modifica archivos.
 */

import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ASSETS = path.join(ROOT, "dist", "assets");
const UNRESOLVED_PATH = "../assets/seed-occlusion.png";

function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

if (!existsSync(ASSETS)) {
  fail("no existe dist/assets; ejecuta `npm run build` antes de este script.");
}

const files = readdirSync(ASSETS);
const bundles = files.filter((file) => file.endsWith(".js"));
const desktopBundles = bundles.filter((file) => /^desktop-.*\.js$/.test(file));

if (desktopBundles.length === 0) {
  fail("no se encontró ningún bundle desktop-*.js en dist/assets.");
}

for (const bundle of bundles) {
  const code = readFileSync(path.join(ASSETS, bundle), "utf8");
  if (code.includes(UNRESOLVED_PATH)) {
    fail(`${bundle} contiene la ruta literal "${UNRESOLVED_PATH}" sin resolver.`);
  }
}

const hashed = files.filter((file) => /^seed-occlusion-[A-Za-z0-9_-]+\.png$/.test(file));
if (hashed.length === 0) {
  fail("no hay PNG con hash (seed-occlusion-*.png) en dist/assets.");
}

console.log(`OK: ${bundles.length} bundles sin la ruta literal; ${hashed.join(", ")} presente.`);
