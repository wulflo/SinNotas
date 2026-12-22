import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guardia del proceso de release: el tag `vX.Y.Z` solo puede publicarse si
 * todas las fuentes de versión coinciden. Si este test falla, ejecuta
 * `npm run release:bump -- X.Y.Z` (o corrige la fuente desviada) antes de
 * taggear. docs/RELEASE.md describe el proceso.
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (relative: string): string => readFileSync(`${root}${relative}`, "utf8");
const pkg = JSON.parse(read("package.json")) as { version: string };
/** Escapa todos los metacaracteres para construir un RegExp desde texto. */
const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const escaped = escapeRegExp(pkg.version);

describe("sincronía de la versión de release", () => {
  it("package.json y package-lock.json coinciden", () => {
    const lock = JSON.parse(read("package-lock.json")) as {
      version: string;
      packages: Record<string, { version: string }>;
    };
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages[""].version).toBe(pkg.version);
  });

  it("tauri.conf.json, Cargo.toml y Cargo.lock coinciden", () => {
    expect((JSON.parse(read("src-tauri/tauri.conf.json")) as { version: string }).version)
      .toBe(pkg.version);
    expect(read("src-tauri/Cargo.toml")).toMatch(new RegExp(`^version = "${escaped}"`, "m"));
    expect(read("src-tauri/Cargo.lock")).toMatch(
      new RegExp(`name = "sin-notas"\\r?\\nversion = "${escaped}"`)
    );
  });

  it("snapcraft.yaml y el metainfo de Flatpak coinciden", () => {
    expect(read("snapcraft.yaml")).toMatch(new RegExp(`^version: '${escaped}'`, "m"));
    expect(read("packaging/flatpak/io.github.wulflo.SinNotas.metainfo.xml")).toContain(
      `<release version="${pkg.version}"`
    );
  });

  it("el User-Agent se deriva de la versión del crate", () => {
    // Un literal volvería a ser una fuente de versión más que sincronizar.
    expect(read("src-tauri/src/remote_image.rs")).toContain(
      'concat!("SinNotas/", env!("CARGO_PKG_VERSION"))'
    );
  });
});
