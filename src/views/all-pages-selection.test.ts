import { describe, expect, it } from "vitest";
import {
  prunePageSelection,
  setVisiblePageSelection,
  togglePageSelection,
} from "./all-pages-selection";

describe("selección múltiple de Todas las páginas", () => {
  it("marca y desmarca una nota sin mutar el set original", () => {
    const initial = new Set(["a"]);
    const marked = togglePageSelection(initial, "b", true);
    expect([...marked].sort()).toEqual(["a", "b"]);
    expect([...initial]).toEqual(["a"]);

    expect([...togglePageSelection(marked, "a", false)]).toEqual(["b"]);
  });

  it("marca o desmarca solo las notas visibles y conserva el resto", () => {
    const initial = new Set(["oculta"]);
    const all = setVisiblePageSelection(initial, ["a", "b"], true);
    expect([...all].sort()).toEqual(["a", "b", "oculta"]);

    const none = setVisiblePageSelection(all, ["a", "b"], false);
    expect([...none]).toEqual(["oculta"]);
  });

  it("poda ids de notas que ya no existen", () => {
    const pruned = prunePageSelection(new Set(["a", "b", "c"]), new Set(["a", "c"]));
    expect([...pruned].sort()).toEqual(["a", "c"]);
  });
});
