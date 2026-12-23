import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import type { HabitDefinition } from "./habits";
import {
  applyDailyTemplateToJournal,
  findDailyTemplatePage,
  isDailyTemplatePage,
  mergeFrontmatterLines,
} from "./daily-template";

function page(overrides: Partial<PageData> = {}): PageData {
  return {
    id: "p-1",
    title: "2026_12_05",
    path: "journals/2026_12_05.md",
    isJournal: true,
    journalDate: "2026-12-05",
    blocks: [{ id: "b-1", type: "text", content: "", children: [] }],
    ...overrides,
  };
}

function habit(key: string): HabitDefinition {
  return { id: key, key, name: key, kind: "number", goal: 1, color: "#3b82f6", chart: "line" };
}

const template = page({
  id: "p-template",
  title: "Plantilla diaria",
  path: "pages/Plantilla diaria.md",
  isJournal: false,
  journalDate: undefined,
  frontmatter: ["daily-template: true", 'mood: ""'],
  blocks: [
    {
      id: "t-1",
      type: "text",
      content: "Hoy {{date}}",
      children: [{ id: "t-2", type: "text", content: "Hijo de {{title}}", children: [] }],
    },
  ],
});

describe("nota-plantilla del diario", () => {
  it("se reconoce por la propiedad daily-template", () => {
    expect(isDailyTemplatePage(template)).toBe(true);
    expect(isDailyTemplatePage(page())).toBe(false);
    expect(findDailyTemplatePage([page(), template])?.id).toBe("p-template");
    expect(findDailyTemplatePage([page()])).toBeNull();
  });
});

describe("applyDailyTemplateToJournal", () => {
  it("clona los bullets con ids nuevos y expande placeholders", () => {
    const journal = page();
    applyDailyTemplateToJournal(journal, template, [habit("ejercicio")]);

    expect(journal.blocks).toHaveLength(1);
    expect(journal.blocks[0].content).toBe("Hoy 2026-12-05");
    expect(journal.blocks[0].id).not.toBe("t-1");
    expect(journal.blocks[0].children[0].content).toBe("Hijo de 2026_12_05");
    expect(journal.blocks[0].children[0].id).not.toBe("t-2");

    expect(journal.frontmatter).toContain('mood: ""');
    expect(journal.frontmatter).toContain('ejercicio: ""');
    // La marca de plantilla no viaja al diario.
    expect(journal.frontmatter?.some((line) => line.startsWith("daily-template"))).toBe(false);
  });

  it("sin plantilla solo añade las propiedades de los hábitos", () => {
    const journal = page();
    applyDailyTemplateToJournal(journal, null, [habit("lectura")]);
    expect(journal.frontmatter).toEqual(['lectura: ""']);
    expect(journal.blocks).toHaveLength(1);
    expect(journal.blocks[0].content).toBe("");
  });
});

describe("mergeFrontmatterLines", () => {
  it("reemplaza por clave y conserva el resto", () => {
    expect(mergeFrontmatterLines(["a: 1", "b: 2"], ["b: 3", "c: 4"])).toEqual([
      "a: 1",
      "b: 3",
      "c: 4",
    ]);
  });
});
