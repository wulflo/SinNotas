import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import {
  ALL_PAGES_FILTER_MAX_DEPTH,
  ALL_PAGES_REGEX_MAX_PATTERN_LENGTH,
  ALL_PAGES_REGEX_MAX_TEXT_LENGTH,
  allPagesPropertyKeys,
  builtinFilterPropertyLabel,
  appendToFilterGroup,
  applyAllPagesPropertyFilters,
  compileFilterRegex,
  countFilterLeaves,
  createFilterId,
  editableAllPagesYaml,
  emptyFilterGroup,
  filterPropertyValue,
  filterTreeLeaves,
  filterTreeRegexErrors,
  matchesAllPagesPropertyFilters,
  matchesFilterTree,
  migrateLegacyFilters,
  normalizeAllPagesPropertyFilters,
  normalizeAllPagesYaml,
  normalizeFilterTree,
  pagePropertyValue,
  pagePropertyValueLines,
  propertiesForNewPageFromFilters,
  pruneFilterDrafts,
  removeFilterNode,
  updateAllPagesYamlProperty,
  updateFilterTree,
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

  it("normaliza un YAML de flujo «{…}» a bloque al escribir", () => {
    const updated = updateAllPagesYamlProperty(
      ["{ template-collection: X }"],
      "template-collection",
      "Y"
    );
    expect(updated).toEqual(["template-collection: Y"]);
    expect(pagePropertyValue(page(updated), "template-collection")).toBe("Y");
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

describe("árbol de filtros", () => {
  it("normaliza y descarta nodos inválidos", () => {
    const tree = normalizeFilterTree({
      kind: "group",
      logic: "or",
      children: [
        { kind: "filter", key: "estado", operator: "equals", value: "leyendo" },
        { kind: "filter", key: "", operator: "equals", value: "x" },
        { kind: "nope" },
      ],
    });
    expect(tree.kind).toBe("group");
    if (tree.kind !== "group") return;
    expect(tree.logic).toBe("or");
    // El nodo inválido se descarta; la hoja sin clave es un borrador y se conserva.
    expect(tree.children).toHaveLength(2);
    // Un borrador no hace que un OR lo cumpla todo.
    expect(matchesFilterTree(page(["nada: x"]), tree)).toBe(false);
    expect(matchesFilterTree(page(["estado: leyendo"]), tree)).toBe(true);
  });

  it("evalúa grupos anidados con and/or", () => {
    const note = page(["estado: leyendo", "autor: Ada"]);
    const tree = normalizeFilterTree({
      kind: "group",
      logic: "and",
      children: [
        { kind: "filter", key: "autor", operator: "equals", value: "Ada" },
        {
          kind: "group",
          logic: "or",
          children: [
            { kind: "filter", key: "estado", operator: "equals", value: "hecho" },
            { kind: "filter", key: "estado", operator: "equals", value: "leyendo" },
          ],
        },
      ],
    });
    expect(matchesFilterTree(note, tree)).toBe(true);
    const failing = normalizeFilterTree({
      kind: "group",
      logic: "and",
      children: [{ kind: "filter", key: "estado", operator: "equals", value: "hecho" }],
    });
    expect(matchesFilterTree(note, failing)).toBe(false);
  });

  it("un grupo vacío no restringe nada", () => {
    expect(matchesFilterTree(page(["x: y"]), emptyFilterGroup())).toBe(true);
  });

  it("migra filtros planos, deduplica y extrae sus hojas", () => {
    const tree = migrateLegacyFilters(
      [
        { key: "estado", operator: "equals", value: "x" },
        { key: "estado", operator: "equals", value: "x" },
        { key: "autor", operator: "is-empty", value: "" },
      ],
      "or"
    );
    expect(tree.kind === "group" && tree.logic).toBe("or");
    expect(filterTreeLeaves(tree)).toHaveLength(2);
    expect(countFilterLeaves(tree)).toBe(2);
  });

  it("respeta el tope de profundidad del árbol", () => {
    let node: Record<string, unknown> = {
      kind: "filter",
      key: "x",
      operator: "equals",
      value: "y",
    };
    for (let depth = 0; depth < 8; depth += 1) {
      node = { kind: "group", logic: "and", children: [node] };
    }
    const tree = normalizeFilterTree(node);
    let depth = 0;
    let cursor = tree;
    while (cursor.kind === "group" && cursor.children[0]) {
      depth += 1;
      cursor = cursor.children[0];
    }
    expect(depth).toBeLessThanOrEqual(ALL_PAGES_FILTER_MAX_DEPTH);
  });
});

describe("edición del árbol de filtros", () => {
  it("añade, actualiza y elimina nodos por id sin mutar el original", () => {
    const root = emptyFilterGroup("and");
    if (root.kind !== "group") throw new Error("raíz de grupo");
    const leaf = { kind: "filter" as const, id: createFilterId(), key: "estado", operator: "equals" as const, value: "x" };
    const withLeaf = appendToFilterGroup(root, root.id, leaf);
    expect(root.children).toHaveLength(0);
    expect(countFilterLeaves(withLeaf)).toBe(1);

    const updated = updateFilterTree(withLeaf, leaf.id, (node) =>
      node.kind === "filter" ? { ...node, value: "y" } : node
    );
    expect(filterTreeLeaves(updated)).toEqual([{ key: "estado", operator: "equals", value: "y" }]);

    expect(countFilterLeaves(removeFilterNode(updated, leaf.id))).toBe(0);
  });

  it("la raíz nunca se elimina", () => {
    const root = emptyFilterGroup();
    expect(removeFilterNode(root, root.id)).toBe(root);
  });

  it("añade un subgrupo anidado y lo evalúa", () => {
    const root = emptyFilterGroup("and");
    if (root.kind !== "group") throw new Error("raíz de grupo");
    const sub = emptyFilterGroup("or");
    if (sub.kind !== "group") throw new Error("subgrupo");
    const withSub = appendToFilterGroup(root, root.id, sub);
    const withLeaf = appendToFilterGroup(withSub, sub.id, {
      kind: "filter",
      id: createFilterId(),
      key: "estado",
      operator: "equals",
      value: "leyendo",
    });
    const note = page(["estado: leyendo"]);
    expect(matchesFilterTree(note, withLeaf)).toBe(true);
  });
});

describe("poda de borradores al guardar una vista", () => {
  it("descarta hojas sin clave y grupos vacíos", () => {
    const root = emptyFilterGroup();
    if (root.kind !== "group") throw new Error("raíz de grupo");
    const withDraft = appendToFilterGroup(root, root.id, {
      kind: "filter",
      id: createFilterId(),
      key: "",
      operator: "equals",
      value: "",
    });
    const withEmptyGroup = appendToFilterGroup(withDraft, root.id, emptyFilterGroup("or"));
    const pruned = pruneFilterDrafts(withEmptyGroup);
    expect(pruned).toMatchObject({ kind: "group", children: [] });
  });
});

describe("propiedades inmutables en filtros", () => {
  const item: PageData = {
    id: "p-1",
    title: "Nota de prueba",
    path: "pages/sub/Nota de prueba.md",
    updatedAtMs: Date.UTC(2026, 11, 5, 10, 0),
    blocks: [{ id: "b1", type: "text", content: "texto #habito", children: [] }],
  };
  const leaf = (key: string, operator: "matches" | "contains", value: string) => ({
    kind: "filter" as const,
    id: "f",
    key,
    operator,
    value,
  });

  it("filtra por regex del título", () => {
    expect(matchesFilterTree(item, leaf("$title", "matches", "^nota"))).toBe(true);
    expect(matchesFilterTree(item, leaf("$title", "matches", "^otra"))).toBe(false);
    // Una regex inválida no rompe la tabla: simplemente no coincide.
    expect(matchesFilterTree(item, leaf("$title", "matches", "["))).toBe(false);
  });

  it("acota el tamaño del patrón y del texto evaluado por regex", () => {
    const pattern = "a".repeat(ALL_PAGES_REGEX_MAX_PATTERN_LENGTH);
    const longPage = page([`x: ${pattern}`]);
    const match = (value: string, target: PageData = longPage): boolean =>
      matchesAllPagesPropertyFilters(target, [{ key: "x", operator: "matches", value }], "and");

    expect(match(pattern)).toBe(true);
    expect(match(`${pattern}a`)).toBe(false);

    const beyondText = page([`x: ${"a".repeat(ALL_PAGES_REGEX_MAX_TEXT_LENGTH)}objetivo`]);
    expect(match("objetivo", beyondText)).toBe(false);
    expect(match("^a", beyondText)).toBe(true);
  });

  it("filtra por ruta, actualización y etiquetas", () => {
    expect(matchesFilterTree(item, leaf("$path", "contains", "pages/sub"))).toBe(true);
    expect(matchesFilterTree(item, leaf("$updated", "contains", "2026-12-05"))).toBe(true);
    expect(matchesFilterTree(item, leaf("$tags", "contains", "habito"))).toBe(true);
  });

  it("distingue las claves inmutables de una propiedad YAML real", () => {
    expect(builtinFilterPropertyLabel("$title")).toBe("Título");
    expect(builtinFilterPropertyLabel("title")).toBeNull();
    expect(filterPropertyValue(item, "$title")).toBe("Nota de prueba");
    expect(filterPropertyValue(item, "title")).toBeUndefined();
  });
});

describe("regex de filtros: compilación, Unicode y tipos de propiedad", () => {
  const regexMatch = (key: string, pattern: string, target: PageData): boolean =>
    matchesAllPagesPropertyFilters(
      target,
      [{ key, operator: "matches", value: pattern }],
      "and"
    );

  it("compila patrones válidos y rechaza los inválidos con un código de error", () => {
    expect(compileFilterRegex("abc")?.ok).toBe(true);
    const invalid = compileFilterRegex("[");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.code).toBe("invalid");

    const tooLong = compileFilterRegex("a".repeat(ALL_PAGES_REGEX_MAX_PATTERN_LENGTH + 1));
    expect(tooLong.ok).toBe(false);
    if (!tooLong.ok) expect(tooLong.code).toBe("too-long");
  });

  it("soporta clases Unicode (\\p{L}) gracias al flag u", () => {
    const compiled = compileFilterRegex("\\p{L}+");
    expect(compiled.ok).toBe(true);
    if (compiled.ok) expect(compiled.regex.test("café")).toBe(true);
  });

  it("normaliza acentos NFC/NFD: un patrón NFC casa con un valor NFD", () => {
    // "café" en NFD = 'c','a','f','e' + U+0301 (acento combinante).
    const nfd = "cafe\u0301";
    const target = page([`nota: ${nfd}`]);
    expect(filterPropertyValue(target, "nota")).toBe(nfd);
    expect(regexMatch("nota", "café", target)).toBe(true);
  });

  it("conserva los saltos de línea de listas y valores multilínea para la regex", () => {
    const target = page(["tags:", "  - uno", "  - dos"]);
    expect(pagePropertyValueLines(target, "tags")).toBe("uno\ndos");
    // El patrón con salto de línea funciona…
    expect(regexMatch("tags", "uno\\ndos", target)).toBe(true);
    // …y los anclajes de fin de línea funcionan por línea (flag m).
    expect(regexMatch("tags", "^dos$", target)).toBe(true);
    // Los patrones históricos con espacio siguen funcionando (compatibilidad).
    expect(regexMatch("tags", "uno dos", target)).toBe(true);
  });

  it("tolera el separador de Windows en $path aunque el modelo guarde '/'", () => {
    const target = page([]);
    target.path = "pages/sub/nota.md";
    expect(regexMatch("$path", "pages/sub", target)).toBe(true);
    // El usuario escribe la ruta con barras invertidas (regex de barra literal).
    expect(regexMatch("$path", "pages\\\\sub", target)).toBe(true);
  });

  it("evalúa regex sobre fechas, números, etiquetas y valores vacíos", () => {
    const target = page([
      "fecha: 2026-12-05",
      "cantidad: 7",
      "estado:",
      "tags: [lectura, blog]",
    ]);
    expect(regexMatch("fecha", "\\d{4}-\\d{2}-\\d{2}", target)).toBe(true);
    expect(regexMatch("cantidad", "^\\d+$", target)).toBe(true);
    expect(regexMatch("tags", "lectura|blog", target)).toBe(true);
    // Una propiedad vacía es una cadena vacía: ^$ casa.
    expect(regexMatch("estado", "^$", target)).toBe(true);
    // Una propiedad ausente no casa aunque el patrón sea vacío.
    expect(regexMatch("ausente", ".*", target)).toBe(false);
  });

  it("no distingue mayúsculas y acentos en el operador regex", () => {
    const target = page(["estado: ÉXITO"]);
    expect(regexMatch("estado", "éxito", target)).toBe(true);
  });

  it("reporta errores de regex por id de hoja para la validación en línea", () => {
    const tree = normalizeFilterTree({
      kind: "group",
      logic: "and",
      children: [
        { kind: "filter", id: "ok", key: "a", operator: "matches", value: "abc" },
        { kind: "filter", id: "bad", key: "b", operator: "matches", value: "[" },
        {
          kind: "filter",
          id: "long",
          key: "c",
          operator: "matches",
          value: "a".repeat(ALL_PAGES_REGEX_MAX_PATTERN_LENGTH + 1),
        },
        { kind: "filter", id: "empty", key: "d", operator: "matches", value: "" },
      ],
    });
    const errors = filterTreeRegexErrors(tree);
    expect(Object.keys(errors).sort()).toEqual(["bad", "long"]);
    expect(errors.bad).toBe("invalid");
    expect(errors.long).toBe("too-long");
  });
});
