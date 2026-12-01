import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const html = readFileSync(`${root}index.html`, "utf8");
const desktop = readFileSync(`${root}src/desktop.ts`, "utf8");
const css = readFileSync(`${root}src/style.css`, "utf8");

describe("menú de exportación de la página", () => {
  it("ofrece abrir con la aplicación predeterminada", () => {
    expect(html).toMatch(/id="btn-open-current-with-app"[\s\S]*?Abrir con aplicación predeterminada<\/button>/);
    expect(desktop).toMatch(/btnOpenCurrentWithApp\?\.addEventListener\("click"/);
    expect(desktop).toMatch(/invoke\("open_note_with_default_app"/);
    expect(desktop).toMatch(/btnOpenCurrentWithApp\.hidden = !isTauri\(\)/);
  });

  it("las opciones usan fuente de control e iconos tokenizados", () => {
    expect((html.match(/class="page-export-icon"/g) ?? []).length).toBe(2);
    expect(css).toMatch(/\.page-export-option\s*\{[^}]*font-size:\s*calc\(12px \* var\(--ls-font-scale, 1\)\)/m);
    expect(css).toMatch(/\.page-export-icon\s*\{[^}]*stroke:\s*currentColor/m);
  });

  it("el botón ya no usa el icono de descarga", () => {
    const toggle = html.slice(html.indexOf('id="btn-open-page-export"'), html.indexOf('id="page-export-dropdown"'));
    expect(toggle).not.toContain("M12 3v12");
    expect(toggle).toContain("M12 16V4");
  });
});
