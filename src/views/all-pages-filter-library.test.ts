import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import {
  emptyFilterGroup,
  matchesFilterTree,
  normalizeFilterTree,
  type AllPagesFilterNode,
} from "./all-pages-properties";
import type { AllPagesSavedFilter, AllPagesSavedView } from "./all-pages-view-config";
import {
  createSavedFilter,
  createSavedView,
  detachFilterReference,
  draftDiffersFromView,
  draftEffectiveTree,
  draftFromTemporary,
  draftFromView,
  draftToSavedView,
  duplicateSavedFilter,
  duplicateSavedView,
  isSameFilterTree,
  moveEntity,
  removeSavedFilterCascade,
  renameSavedEntity,
  resolveViewFilterTree,
  updateSavedFilterTree,
  updateSavedView,
} from "./all-pages-filter-library";

const page = (frontmatter: string[] = []): PageData => ({
  id: "p1",
  title: "Página",
  path: "pages/pagina.md",
  blocks: [],
  frontmatter,
});

const leaf = (key: string, value: string, id = `leaf-${key}`): AllPagesFilterNode => ({
  kind: "filter",
  id,
  key,
  operator: "contains",
  value,
});

const group = (children: AllPagesFilterNode[], logic: "and" | "or" = "and"): AllPagesFilterNode => ({
  kind: "group",
  id: `g-${children.map((c) => c.id).join("-")}`,
  logic,
  children,
});

const savedFilter = (id: string, name: string, tree: AllPagesFilterNode): AllPagesSavedFilter => ({
  id,
  name,
  filter: tree,
});

const savedView = (
  id: string,
  name: string,
  filter: AllPagesFilterNode,
  filterIds: string[] = []
): AllPagesSavedView => ({ id, name, filter, filterIds });

describe("biblioteca de filtros guardados", () => {
  it("crea filtros y vistas normalizando el nombre y el árbol", () => {
    const filter = createSavedFilter("  Estado  ", group([leaf("status", "activo")]));
    expect(filter.name).toBe("Estado");
    expect(filter.id).toBeTruthy();
    expect(filter.filter.kind).toBe("group");

    const view = createSavedView(" Vista ", group([leaf("tipo", "nota")]), ["f1"]);
    expect(view.name).toBe("Vista");
    expect(view.filterIds).toEqual(["f1"]);
  });

  it("renombra y actualiza el árbol de un filtro sin perder el id", () => {
    const filter = savedFilter("f1", "Viejo", group([leaf("a", "1")]));
    const renamed = renameSavedEntity(filter, "Nuevo");
    expect(renamed.id).toBe("f1");
    expect(renamed.name).toBe("Nuevo");

    const updated = updateSavedFilterTree(filter, group([leaf("b", "2")]));
    expect(isSameFilterTree(updated.filter, group([leaf("b", "2")]))).toBe(true);
  });

  it("duplica con id nuevo y conserva el contenido", () => {
    const filter = savedFilter("f1", "Estado", group([leaf("status", "x")]));
    const copy = duplicateSavedFilter(filter, "Estado copia");
    expect(copy.id).not.toBe("f1");
    expect(copy.name).toBe("Estado copia");
    expect(copy.filter).toEqual(filter.filter);

    const view = savedView("v1", "Vista", group([leaf("a", "1")]), ["f1"]);
    const viewCopy = duplicateSavedView(view);
    expect(viewCopy.id).not.toBe("v1");
    expect(viewCopy.filterIds).toEqual(["f1"]);
  });

  it("mueve entidades hacia arriba y abajo", () => {
    const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(moveEntity(items, "b", -1).map((i) => i.id)).toEqual(["b", "a", "c"]);
    expect(moveEntity(items, "b", 1).map((i) => i.id)).toEqual(["a", "c", "b"]);
    // En los extremos no se mueve.
    expect(moveEntity(items, "a", -1).map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(moveEntity(items, "c", 1).map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("borra un filtro y lo desvincula de las vistas que lo usan", () => {
    const filters = [savedFilter("f1", "A", emptyFilterGroup()), savedFilter("f2", "B", emptyFilterGroup())];
    const views = [
      savedView("v1", "Usa f1", emptyFilterGroup(), ["f1", "f2"]),
      savedView("v2", "Solo f2", emptyFilterGroup(), ["f2"]),
    ];
    const result = removeSavedFilterCascade(filters, views, "f1");
    expect(result.filters.map((f) => f.id)).toEqual(["f2"]);
    expect(result.views[0].filterIds).toEqual(["f2"]);
    expect(result.views[1].filterIds).toEqual(["f2"]);
  });
});

describe("resolución de vistas con filtros referenciados", () => {
  const filters = [
    savedFilter("f-estado", "Estado activo", group([leaf("status", "activo", "l-estado")])),
    savedFilter("f-tipo", "Tipo nota", group([leaf("tipo", "nota", "l-tipo")])),
  ];

  it("sin referencias usa el árbol propio", () => {
    const view = savedView("v1", "Solo propio", group([leaf("x", "1", "l-x")]));
    const tree = resolveViewFilterTree(view, filters);
    const match = page(["x: 1"]);
    const noMatch = page(["x: 2"]);
    expect(matchesFilterTree(match, tree)).toBe(true);
    expect(matchesFilterTree(noMatch, tree)).toBe(false);
  });

  it("combina condiciones propias y referenciadas con AND", () => {
    const view = savedView(
      "v1",
      "Compuesta",
      group([leaf("propia", "si", "l-propia")]),
      ["f-estado"]
    );
    const tree = resolveViewFilterTree(view, filters);
    expect(matchesFilterTree(page(["propia: si", "status: activo"]), tree)).toBe(true);
    expect(matchesFilterTree(page(["propia: si", "status: pausado"]), tree)).toBe(false);
    expect(matchesFilterTree(page(["propia: no", "status: activo"]), tree)).toBe(false);
  });

  it("combina varias referencias y tolera ids que ya no existen", () => {
    const view = savedView("v1", "Dos refs", emptyFilterGroup(), [
      "f-estado",
      "f-tipo",
      "f-ausente",
    ]);
    const tree = resolveViewFilterTree(view, filters);
    expect(matchesFilterTree(page(["status: activo", "tipo: nota"]), tree)).toBe(true);
    expect(matchesFilterTree(page(["status: activo", "tipo: tarea"]), tree)).toBe(false);
  });

  it("una referencia huérfana no deja un grupo AND vacío que restrinja de más", () => {
    const view = savedView("v1", "Huérfana", emptyFilterGroup(), ["f-ausente"]);
    const tree = resolveViewFilterTree(view, filters);
    expect(tree.kind).toBe("group");
    if (tree.kind === "group") expect(tree.children).toHaveLength(0);
    expect(matchesFilterTree(page(["cualquier: cosa"]), tree)).toBe(true);
  });

  it("desvincula una referencia copiando su árbol a las condiciones propias", () => {
    const view = savedView(
      "v1",
      "Con ref",
      group([leaf("propia", "si", "l-propia")]),
      ["f-estado"]
    );
    const detached = detachFilterReference(view, "f-estado", filters);
    expect(detached.filterIds).toEqual([]);
    // El árbol copiado sigue filtrando por status.
    expect(matchesFilterTree(page(["propia: si", "status: activo"]), detached.filter)).toBe(true);
    expect(matchesFilterTree(page(["propia: si", "status: no"]), detached.filter)).toBe(false);
    // La vista original no mutó.
    expect(view.filterIds).toEqual(["f-estado"]);
  });
});

describe("borrador del panel", () => {
  it("nace de una vista y vuelve a ella conservando ids y referencias", () => {
    const view = savedView("v1", "Vista", group([leaf("a", "1")]), ["f1"]);
    const draft = draftFromView(view);
    expect(draft.activeViewId).toBe("v1");
    expect(draft.name).toBe("Vista");
    expect(draft.filterIds).toEqual(["f1"]);

    const saved = draftToSavedView(draft);
    expect(saved.id).toBe("v1");
    expect(saved.name).toBe("Vista");
    expect(saved.filterIds).toEqual(["f1"]);
    expect(isSameFilterTree(saved.filter, view.filter)).toBe(true);
  });

  it("el borrador temporal no tiene vista activa", () => {
    const draft = draftFromTemporary(group([leaf("a", "1")]));
    expect(draft.activeViewId).toBeNull();
    expect(draft.name).toBe("");
    expect(draft.filterIds).toEqual([]);
  });

  it("resuelve el árbol efectivo del borrador con los filtros guardados", () => {
    const filters = [savedFilter("f1", "F", group([leaf("status", "ok")]))];
    const draft = draftFromTemporary(group([leaf("a", "1")]));
    draft.filterIds = ["f1"];
    const tree = draftEffectiveTree(draft, filters);
    expect(matchesFilterTree(page(["a: 1", "status: ok"]), tree)).toBe(true);
    expect(matchesFilterTree(page(["a: 1", "status: no"]), tree)).toBe(false);
  });

  it("detecta cambios respecto a la vista guardada", () => {
    const view = savedView("v1", "Vista", group([leaf("a", "1")]), ["f1"]);
    const draft = draftFromView(view);
    expect(draftDiffersFromView(draft, view)).toBe(false);

    draft.name = "Otro nombre";
    expect(draftDiffersFromView(draft, view)).toBe(true);

    const draft2 = draftFromView(view);
    draft2.filterIds = [];
    expect(draftDiffersFromView(draft2, view)).toBe(true);

    const draft3 = draftFromView(view);
    draft3.ownTree = normalizeFilterTree(group([leaf("a", "2")]));
    expect(draftDiffersFromView(draft3, view)).toBe(true);
  });

  it("updateSavedView aplica cambios parciales", () => {
    const view = savedView("v1", "V", emptyFilterGroup(), ["f1"]);
    const updated = updateSavedView(view, { name: "Nueva", filterIds: ["f2"] });
    expect(updated.name).toBe("Nueva");
    expect(updated.filterIds).toEqual(["f2"]);
    expect(updated.id).toBe("v1");
  });
});
