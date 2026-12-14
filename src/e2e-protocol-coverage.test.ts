import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Guardia de completitud del protocolo E2E: si se añade un control a
 * index.html o una acción a la app Mobile, debe quedar listado en la skill
 * `protocolo-e2e` (SKILL.md o sus referencias).
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const read = (relative: string): string => readFileSync(`${root}${relative}`, "utf8");

const html = read("index.html");
const mobileSource = read("src/mobile/review-app.ts");
const skillFiles = [
  ".agents/skills/protocolo-e2e/SKILL.md",
  ".agents/skills/protocolo-e2e/references/DESKTOP.md",
  ".agents/skills/protocolo-e2e/references/MOBILE.md",
  ".agents/skills/protocolo-e2e/references/COMUN.md",
];
const protocol = skillFiles.map(read).join("\n");
const mobileProtocol = read(".agents/skills/protocolo-e2e/references/MOBILE.md");
const commonProtocol = read(".agents/skills/protocolo-e2e/references/COMUN.md");

function desktopControlIds(): string[] {
  const ids = new Set<string>();
  for (const match of html.matchAll(
    /<(button|input|select|textarea|a|details|summary)\b[^>]*?\bid="([^"]+)"/g
  )) {
    ids.add(match[2]);
  }
  return [...ids];
}

function mobileActions(): string[] {
  const actions = new Set<string>();
  for (const match of mobileSource.matchAll(/data-action="([^"]+)"/g)) {
    if (match[1].includes("${")) continue;
    actions.add(match[1]);
  }
  return [...actions];
}

describe("cobertura del protocolo E2E", () => {
  it("cada control con id de index.html aparece en el protocolo", () => {
    expect(desktopControlIds().filter((id) => !protocol.includes(id))).toEqual([]);
  });

  it("cada acción Mobile aparece en MOBILE.md", () => {
    expect(mobileActions().filter((action) => !mobileProtocol.includes(action))).toEqual([]);
  });

  it("las 7 pestañas de Ajustes y las 9 vistas están cubiertas", () => {
    const tabLabels: Record<string, string> = {
      appearance: "Apariencia",
      flashcards: "Flashcards",
      focus: "Enfoque",
      saved: "Guardado",
      shortcuts: "Atajos",
      advanced: "Avanzado",
      about: "Acerca de",
    };
    const tabs = new Set(
      [...html.matchAll(/data-settings-tab="([^"]+)"/g)].map((match) => match[1])
    );
    expect([...tabs]).toHaveLength(7);
    for (const tab of tabs) expect(protocol).toContain(tabLabels[tab]);

    const viewLabels: Record<string, string> = {
      "view-editor": "Editor",
      "view-journals": "Diarios",
      "view-flashcards": "Flashcards",
      "view-productivity": "Productividad",
      "view-graph": "Grafo",
      "view-kanban": "Tareas",
      "view-all-pages": "Todas las páginas",
      "view-bibliography": "Bibliografía",
      "view-pdf": "Documentos",
    };
    const views = new Set(
      [...html.matchAll(/<section class="view-panel[^"]*" id="(view-[^"]+)"/g)].map(
        (match) => match[1]
      )
    );
    expect(views.size).toBe(9);
    for (const view of views) expect(protocol).toContain(viewLabels[view]);
  });

  it("la matriz común cubre los 5 idiomas", () => {
    for (const language of ["es", "en", "zh", "ko", "hi"]) {
      expect(commonProtocol).toContain(language);
    }
  });
});
