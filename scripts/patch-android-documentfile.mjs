import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// tauri-plugin-android-fs 2.0.1 usa androidx.documentfile.provider.DocumentFile
// para borrar archivos SAF, pero su build.gradle.kts no declara la dependencia.
// Sin ella, delete_page/rename_page fallan en Android con
// "Failed resolution of: Landroidx/documentfile/provider/DocumentFile;".
const GRADLE_PATH = resolve("src-tauri/gen/android/app/build.gradle.kts");
const MARKER = "androidx.documentfile:documentfile";
const DEPENDENCY = '    implementation("androidx.documentfile:documentfile:1.0.1")';

let source;
try {
  source = readFileSync(GRADLE_PATH, "utf8");
} catch {
  console.error(
    "No se encontró src-tauri/gen/android/app/build.gradle.kts. " +
      "Ejecutá `npm run tauri android init -- --ci` antes de `npm run android:patch`."
  );
  process.exit(1);
}

if (source.includes(MARKER)) {
  console.log(`La dependencia de documentfile ya está en ${GRADLE_PATH}`);
  process.exit(0);
}

const dependencies = source.match(/dependencies\s*\{[\s\S]*?\n\}/);
if (!dependencies) {
  throw new Error(`No se encontró el bloque dependencies en ${GRADLE_PATH}`);
}
const patched = dependencies[0].replace(/\n\}/, `\n${DEPENDENCY}\n}`);
writeFileSync(GRADLE_PATH, source.replace(dependencies[0], patched), "utf8");
console.log(`Dependencia de documentfile añadida en ${GRADLE_PATH}`);
