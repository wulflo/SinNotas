// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { filterTreeLeaves } from "./all-pages-properties";
import {
  ALL_PAGES_COLUMN_IDS,
  ALL_PAGES_VIEW_STORAGE_KEY,
  allPagesPropertyColumnId,
  defaultAllPagesViewConfig,
  normalizeAllPagesViewConfig,
  persistAllPagesViewConfig,
  readAllPagesViewConfig,
  reorderAllPagesColumns,
  reorderAllPagesPropertyColumns,
  setAllPagesColumnVisibility,
} from "./all-pages-view-config";

describe("all-pages-view-config", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("los defaults muestran título y actualización, con acciones al final", () => {
    const config = defaultAllPagesViewConfig();
    expect(config.columnOrder).toEqual([...ALL_PAGES_COLUMN_IDS]);
    expect(config.hidden).toEqual([]);
    expect(config.sort).toEqual(["updated-desc"]);
    expect(config.propertyColumns).toEqual([]);
    expect(config.filterTree).toMatchObject({ kind: "group", logic: "and" });
    expect(config.savedViews).toEqual([]);
    expect(config.activeViewId).toBeNull();
  });

  it("normaliza columnas duplicadas/desconocidas y anchos fuera de rango", () => {
    const config = normalizeAllPagesViewConfig({
      version: 1,
      columnOrder: ["title", "title", "falsa", "blocks"],
      hidden: ["kind", "kind", "nope"],
      widths: { title: 5, blocks: 99999, kind: "x" },
      sort: ["title-asc", "mala", "created-desc"],
      propertyFilters: [
        { key: "status", operator: "equals", value: "active" },
        { key: "tags", operator: "invalid", value: "work" },
      ],
      propertyFilterLogic: "or",
    });
    expect(config.columnOrder).toEqual([...ALL_PAGES_COLUMN_IDS]);
    expect(config.hidden).toEqual([]);
    expect(config.widths.title).toBe(48);
    expect(config.sort).toEqual(["title-asc"]);
    // Los campos planos antiguos se migran al árbol de filtros.
    expect(filterTreeLeaves(config.filterTree)).toEqual([
      { key: "status", operator: "equals", value: "active" },
    ]);
    expect(config.filterTree).toMatchObject({ kind: "group", logic: "or" });
  });

  it("usa mínimos reducidos en columnas fijas y de propiedades", () => {
    const config = normalizeAllPagesViewConfig({
      version: 1,
      propertyColumns: ["status"],
      widths: {
        title: 5,
        updated: 5,
        actions: 5,
        "property:status": 5,
      },
    });
    expect(config.widths.title).toBe(48);
    expect(config.widths.updated).toBe(56);
    expect(config.widths.actions).toBe(40);
    expect(config.widths["property:status"]).toBe(48);
  });

  it("normaliza columnas YAML personalizadas y conserva su orden y ancho", () => {
    const config = normalizeAllPagesViewConfig({
      version: 1,
      propertyColumns: ["status", "topic", "status", ""],
      columnOrder: ["title", "property:topic", "updated", "property:unknown"],
      widths: { "property:topic": 260, "property:unknown": 300 },
    });

    expect(config.propertyColumns).toEqual(["status", "topic"]);
    expect(config.columnOrder).toEqual([
      "title", "property:topic", "updated", "tags", "incoming", "outgoing",
      "actions", "property:status",
    ]);
    expect(config.widths["property:topic"]).toBe(260);
    // Sin ancho guardado la columna se ajusta al contenido al renderizar.
    expect(config.widths["property:status"]).toBeUndefined();
    expect(config.widths["property:unknown"]).toBeUndefined();
  });

  it("reordena cualquier columna, fija o de propiedad", () => {
    const config = defaultAllPagesViewConfig();
    expect(reorderAllPagesColumns(config, "actions", "title")).toBe(true);
    expect(config.columnOrder.slice(0, 2)).toEqual(["actions", "title"]);
    expect(reorderAllPagesColumns(config, "actions", "actions")).toBe(false);
  });

  it("reordena solo las columnas YAML sin mover las columnas fijas", () => {
    const config = defaultAllPagesViewConfig();
    config.propertyColumns = ["status", "topic", "owner"];
    config.columnOrder = [
      "title", "property:status", "property:topic", "property:owner", "updated", "actions",
    ];

    expect(reorderAllPagesPropertyColumns(config, "owner", "status")).toBe(true);
    expect(config.propertyColumns).toEqual(["owner", "status", "topic"]);
    expect(config.columnOrder).toEqual([
      "title", "property:owner", "property:status", "property:topic", "updated", "actions",
    ]);
    expect(reorderAllPagesPropertyColumns(config, "missing", "status")).toBe(false);
  });

  it("permite ocultar y volver a mostrar las columnas fijas configurables", () => {
    const config = defaultAllPagesViewConfig();

    expect(setAllPagesColumnVisibility(config, "updated", false)).toBe(true);
    expect(setAllPagesColumnVisibility(config, "actions", false)).toBe(true);
    expect(config.hidden).toEqual(["updated", "actions"]);
    expect(setAllPagesColumnVisibility(config, "actions", false)).toBe(false);

    expect(setAllPagesColumnVisibility(config, "updated", true)).toBe(true);
    expect(config.hidden).toEqual(["actions"]);
  });

  it("oculta una propiedad activa sin quitarla de la tabla", () => {
    const config = defaultAllPagesViewConfig();
    config.propertyColumns = ["estado"];
    config.columnOrder.push(allPagesPropertyColumnId("estado"));

    expect(setAllPagesColumnVisibility(config, allPagesPropertyColumnId("estado"), false))
      .toBe(true);
    expect(config.hidden).toEqual(["property:estado"]);
    expect(config.propertyColumns).toEqual(["estado"]);

    expect(setAllPagesColumnVisibility(config, allPagesPropertyColumnId("estado"), true))
      .toBe(true);
    expect(config.hidden).toEqual([]);
  });

  it("descarta versiones desconocidas y JSON roto", () => {
    expect(normalizeAllPagesViewConfig({ version: 99 }).sort).toEqual(["updated-desc"]);
    expect(normalizeAllPagesViewConfig(null).columnOrder).toEqual([...ALL_PAGES_COLUMN_IDS]);
  });

  it("migra las claves históricas una sola vez", () => {
    localStorage.setItem("sinnotas-all-pages-widths", JSON.stringify({ title: 420, fake: 9 }));
    localStorage.setItem("sinnotas-all-pages-sort", "title-desc");
    const config = readAllPagesViewConfig();
    expect(config.widths.title).toBe(420);
    expect(config.sort).toEqual(["title-desc"]);
    expect(localStorage.getItem(ALL_PAGES_VIEW_STORAGE_KEY)).toContain("title-desc");
  });

  it("round-trip por localStorage", () => {
    const config = defaultAllPagesViewConfig();
    config.hidden = [];
    config.propertyColumns = ["status"];
    config.columnOrder.splice(config.columnOrder.indexOf("updated"), 0, "property:status");
    config.widths["property:status"] = 220;
    config.sort = ["title-asc", "updated-desc"];
    config.filterTree = {
      kind: "group",
      id: "grupo-raiz",
      logic: "or",
      children: [
        { kind: "filter", id: "hoja-1", key: "status", operator: "equals", value: "active" },
      ],
    };
    persistAllPagesViewConfig(config);
    expect(readAllPagesViewConfig()).toEqual(config);
  });

  it("migra una config v1: añade savedFilters y filterIds sin perder vistas", () => {
    const migrated = normalizeAllPagesViewConfig({
      version: 1,
      savedViews: [
        {
          id: "v1",
          name: "Lectura",
          filter: {
            kind: "group",
            id: "g1",
            logic: "and",
            children: [
              { kind: "filter", id: "f1", key: "status", operator: "equals", value: "leyendo" },
            ],
          },
        },
      ],
      activeViewId: "v1",
    });
    expect(migrated.version).toBe(2);
    expect(migrated.savedFilters).toEqual([]);
    expect(migrated.savedViews).toHaveLength(1);
    expect(migrated.savedViews[0].id).toBe("v1");
    expect(migrated.savedViews[0].filterIds).toEqual([]);
    expect(migrated.activeViewId).toBe("v1");
    expect(filterTreeLeaves(migrated.savedViews[0].filter)).toEqual([
      { key: "status", operator: "equals", value: "leyendo" },
    ]);
  });

  it("en v2 conserva filtros guardados y descarta referencias huérfanas", () => {
    const config = normalizeAllPagesViewConfig({
      version: 2,
      savedFilters: [
        {
          id: "sf1",
          name: "Estado",
          filter: { kind: "group", id: "sg1", logic: "and", children: [] },
        },
        // Sin nombre: se descarta.
        { id: "sfX", filter: { kind: "group", id: "x", logic: "and", children: [] } },
      ],
      savedViews: [
        {
          id: "sv1",
          name: "Vista",
          filter: { kind: "group", id: "vg1", logic: "and", children: [] },
          filterIds: ["sf1", "sf-ausente", "sf1"],
        },
      ],
    });
    expect(config.savedFilters.map((f) => f.id)).toEqual(["sf1"]);
    expect(config.savedViews[0].filterIds).toEqual(["sf1"]);
  });
});
