import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const app = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");
const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");

describe("Menú de Mobile", () => {
  it("los botones del menú no llevan descripciones", () => {
    const nav = app.match(/<nav class="mobile-drawer-sections"[\s\S]*?<\/nav>/)?.[0] ?? "";
    expect(nav).not.toContain("<small>");
    expect(nav).toContain("<strong>${translate(\"Repaso\")}</strong>");
  });

  it("abrir el menú no desmonta la sección activa", () => {
    const openDrawer = app.match(/private openDrawer\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(openDrawer).not.toContain("closeDrawerSection");
    expect(openDrawer).toContain("this.refs.drawer.hidden = false");
  });

  it("el menú abre aunque la bóveda esté cargando", () => {
    const openDrawer = app.match(/private openDrawer\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
    expect(openDrawer).not.toContain("if (this.busy)");
    expect(app).toContain('if (this.busy && action !== "menu" && action !== "close-drawer") return;');
  });

  it("la rejilla del botón usa una sola fila", () => {
    expect(css).toMatch(/\.mobile-drawer-action\s*\{[^}]*grid-template-rows:\s*auto\s*;/m);
    expect(css).not.toMatch(/\.mobile-drawer-action small\s*\{/);
  });
});
