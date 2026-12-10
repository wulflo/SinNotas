import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import {
  allPagesPropertyKeys,
  applyAllPagesPropertyFilters,
  editableAllPagesYaml,
  matchesAllPagesPropertyFilters,
  normalizeAllPagesPropertyFilters,
  normalizeAllPagesYaml,
  pagePropertyValue,
  propertiesForNewPageFromFilters,
  updateAllPagesYamlProperty,
} from "./all-pages-properties";

const page = (frontmatter: string[] = []): PageData => ({
  id: "page",
  title: "Page",
  path: "page.md",
  blocks: [],
  frontmatter,
});

describe("all-pages-properties", () => {
  it("encuentra propiedades YAML de primer nivel y lee valores escalares y listas", () => {
    const item = page([
      "title: Research",
      "tags:",
      "  - health",
      "  - sleep",
      "details:",
      "  owner: Ana",
      "pinned:: true",
    ]);

    expect(allPagesPropertyKeys([item])).toEqual(["details", "tags", "title"]);
    expect(pagePropertyValue(item, "title")).toBe("Research");
    expect(pagePropertyValue(item, "tags")).toBe("health sleep");
    expect(pagePropertyValue(item, "details")).toBe("owner: Ana");
    expect(pagePropertyValue(item, "missing")).toBeUndefined();
  });

  it("conserva comas y almohadillas dentro de escalares YAML entrecomillados", () => {
    const item = page([
      '"topic: label": "sleep, rest # note"',
      'tags: ["health, sleep", work]',
    ]);

    expect(allPagesPropertyKeys([item])).toEqual(["tags", "topic: label"]);
    expect(pagePropertyValue(item, "topic: label")).toBe("sleep, rest # note");
    expect(pagePropertyValue(item, "tags")).toBe("health, sleep work");
  });

  it("aplica condiciones AND/OR y trata campos ausentes como vacíos", () => {
    const first = page(["status: active", "tags: [reading, work]"]);
    const second = page(["status: paused", "tags: [work]"]);
    const filters = [
      { key: "status", operator: "equals" as const, value: "active" },
      { key: "tags", operator: "contains" as const, value: "work" },
    ];

    expect(matchesAllPagesPropertyFilters(first, filters, "and")).toBe(true);
    expect(matchesAllPagesPropertyFilters(second, filters, "and")).toBe(false);
    expect(matchesAllPagesPropertyFilters(second, filters, "or")).toBe(true);
    expect(matchesAllPagesPropertyFilters(page(), [
      { key: "status", operator: "is-empty", value: "" },
    ], "and")).toBe(true);
    expect(applyAllPagesPropertyFilters([first, second], [filters[0]], "and")).toEqual([first]);
  });

  it("oculta del editor las líneas de fijado gestionadas por la app", () => {
    expect(editableAllPagesYaml([
      "title: Research",
      "pinned:: true",
      "pinned-at:: 2026-12-01T10:00:00.000Z",
    ])).toBe("title: Research");
  });

  it("actualiza o elimina una propiedad sin perder las demás ni las líneas de fijado", () => {
    const initial = ["title: Research", "# comentario", "pinned:: true"];
    const updated = updateAllPagesYamlProperty(initial, "status", "in progress");

    expect(pagePropertyValue(page(updated), "title")).toBe("Research");
    expect(pagePropertyValue(page(updated), "status")).toBe("in progress");
    expect(updated).toContain("# comentario");
    expect(updated).not.toContain("pinned:: true");

    const removed = updateAllPagesYamlProperty(updated, "status", "");
    expect(pagePropertyValue(page(removed), "status")).toBeUndefined();
    expect(pagePropertyValue(page(removed), "title")).toBe("Research");
  });

  it("permite crear una propiedad cuando la página aún no tiene frontmatter", () => {
    const updated = updateAllPagesYamlProperty([], "tags", "work, reading");

    expect(pagePropertyValue(page(updated), "tags")).toBe("work, reading");
  });

  it("descarta filtros guardados incompletos o con operadores desconocidos", () => {
    expect(normalizeAllPagesPropertyFilters([
      { key: "status", operator: "equals", value: "active" },
      { key: "", operator: "equals", value: "active" },
      { key: "status", operator: "script", value: "active" },
    ])).toEqual([{ key: "status", operator: "equals", value: "active" }]);
  });
});

describe("propertiesForNewPageFromFilters", () => {
  it("convierte los filtros positivos en propiedades iniciales", () => {
    expect(
      propertiesForNewPageFromFilters([
        { key: " estado ", operator: "equals", value: "leyendo" },
        { key: "tags", operator: "contains", value: "rust" },
      ])
    ).toEqual([
      { key: "estado", value: "leyendo" },
      { key: "tags", value: "rust" },
    ]);
  });

  it("ignora filtros negativos o vacíos y deduplica por clave", () => {
    expect(
      propertiesForNewPageFromFilters([
        { key: "estado", operator: "not-equals", value: "hecho" },
        { key: "autor", operator: "is-empty", value: "" },
        { key: "tipo", operator: "equals", value: "libro" },
        { key: "tipo", operator: "equals", value: "otro" },
      ])
    ).toEqual([{ key: "tipo", value: "libro" }]);
  });
});

describe("normalizeAllPagesYaml", () => {
  it("acepta un bloque válido y conserva sus líneas", () => {
    expect(normalizeAllPagesYaml("estado: leyendo\nrevisado: yes")).toEqual([
      "estado: leyendo",
      "revisado: yes",
    ]);
  });

  it("un bloque vacío no declara propiedades", () => {
    expect(normalizeAllPagesYaml("  \n ")).toEqual([]);
  });

  it("rechaza YAML inválido o que no sea un objeto", () => {
    expect(() => normalizeAllPagesYaml("a: [")).toThrow();
    expect(() => normalizeAllPagesYaml("- uno\n- dos")).toThrow("objeto YAML");
  });
});
