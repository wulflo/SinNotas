#!/usr/bin/env node
/**
 * flatpak-submission.mjs — arma la carpeta lista para copiar al fork de
 * `flathub/flathub`:
 *
 *   npm run flatpak:submission
 *
 * Parte del manifest de validación (`packaging/flatpak/flathub/`), cambia la
 * fuente `dir` por el tag git de la versión actual y aplana las rutas para que
 * todo viva en la raíz del repo de envío. También copia metainfo, desktop,
 * icono, módulos de GN/PDFium y las fuentes de dependencias generadas.
 *
 * No abre el PR (política de IA de Flathub): solo prepara los archivos.
 */
import { execSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = path.join(ROOT, "packaging/flatpak/flathub");
const OUT = path.join(ROOT, "packaging/flatpak/submission");
const APP_ID = "io.github.wulflo.SinNotas";
const version = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const tag = `v${version}`;
let commit = "";
try {
  commit = execSync(`git rev-list -n 1 ${tag}`, { cwd: ROOT, encoding: "utf8" }).trim();
} catch {
  console.error(`No existe el tag ${tag}. Crea la release antes de generar el envío.`);
  process.exit(1);
}
try {
  const stale = execSync(`git diff --name-only ${tag} -- package-lock.json src-tauri/Cargo.lock`, {
    cwd: ROOT,
    encoding: "utf8",
  }).trim();
  if (stale) {
    console.warn(
      `Aviso: ${stale.split("\n").join(", ")} difieren de ${tag}; regenera las fuentes de dependencias.`
    );
  }
} catch {
  // Sin git no se puede comparar; el build lo detectará.
}

const read = (relative) => readFileSync(path.join(SOURCE, relative), "utf8");
const requireText = (text, from, to, label) => {
  if (!text.includes(from)) {
    console.error(`No se encontró ${label} en el manifest.`);
    process.exit(1);
  }
  return text.replace(from, to);
};

let manifest = read(`${APP_ID}.yml`);
manifest = requireText(
  manifest,
  `      # En el envío a Flathub: type: git + tag/commit de la release.
      - type: dir
        path: ../../..
        skip:
          - .git
          - .flatpak-builder
          - builddir
          - dist
          - node_modules
          - repo
          - src-tauri/target
`,
  `      - type: git
        url: https://github.com/wulflo/SinNotas.git
        tag: ${tag}
        commit: ${commit}
        x-checker-data:
          type: git
          tag-pattern: "^v([0-9.]+)$"
          is-main-source: true
`,
  "la fuente dir"
);
manifest = requireText(
  manifest,
  "path: ../io.github.wulflo.SinNotas.metainfo.xml",
  "path: io.github.wulflo.SinNotas.metainfo.xml",
  "la ruta del metainfo"
);
manifest = requireText(
  manifest,
  "path: ../../../src-tauri/icons/128x128@2x.png",
  "path: 128x128@2x.png",
  "la ruta del icono"
);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
writeFileSync(path.join(OUT, `${APP_ID}.yml`), manifest);

const copies = [
  [`${APP_ID}.metainfo.xml`, path.join(ROOT, "packaging/flatpak", `${APP_ID}.metainfo.xml`)],
  [`${APP_ID}.desktop`, path.join(SOURCE, `${APP_ID}.desktop`)],
  ["gn.yml", path.join(SOURCE, "gn.yml")],
  ["pdfium.yml", path.join(SOURCE, "pdfium.yml")],
  ["generate_shim_headers.py", path.join(SOURCE, "generate_shim_headers.py")],
  ["128x128@2x.png", path.join(ROOT, "src-tauri/icons/128x128@2x.png")],
];
for (const name of ["node-sources.json", "cargo-sources.json"]) {
  copies.push([name, path.join(SOURCE, name)]);
}
for (const [name, from] of copies) {
  if (!existsSync(from)) {
    console.error(`Falta ${from}: genera las fuentes de dependencias antes (ver README de flathub).`);
    process.exit(1);
  }
  copyFileSync(from, path.join(OUT, name));
}

writeFileSync(
  path.join(OUT, "PERMISSIONS.md"),
  `# Permissions justification (${APP_ID})

- \`--filesystem=home\`: Sin Notas is a file-first outliner. Its core purpose is
  reading and writing a Markdown vault the user picks anywhere under their home
  directory, including attachments, PDFs and images inside that folder. The
  vault is opened with a native folder chooser, but the app needs ongoing
  read/write access to every file in it (indexing, search, watching for external
  changes), so a one-shot document portal is not enough.
- \`--share=network\`: bibliography metadata lookup (Crossref, Open Library) and
  validated remote cover images. The built-in updater detects Flatpak at runtime
  and stays disabled: updates come from Flathub.
- \`--share=ipc\`, \`--socket=wayland\`, \`--socket=fallback-x11\`, \`--device=dri\`:
  standard WebKitGTK window and rendering access.
`
);

writeFileSync(
  path.join(OUT, "README.md"),
  `# Envío a Flathub (${tag})

Generado con \`npm run flatpak:submission\`. Copia el contenido de esta carpeta a
tu fork de \`flathub/flathub\` en una rama creada desde \`new-pr\` y abre el PR
contra \`new-pr\` con el título \`Add ${APP_ID}\`.

El PR, su descripción (puedes partir de \`PERMISSIONS.md\`) y las respuestas a los
revisores debes escribirlos tú: la política de IA de Flathub no permite que los
genere un agente.
`
);

console.log(`Envío ${tag} (${commit.slice(0, 7)}) preparado en ${path.relative(ROOT, OUT)}/`);
