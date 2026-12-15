import { describe, expect, it } from "vitest";
import { BlockNode } from "../types";
import {
  enterAtEnd,
  expandAncestorsToBlock,
  getFlatVisibleBlocks,
  getHighestSelectedRoot,
  indentBlock,
  indentBlocks,
  insertImageBlockAfter,
  moveBlocksTo,
  outdentBlock,
  removeBlock,
  removeBlocks,
  splitBlock,
} from "./tree-engine";

function block(id: string, content: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content, children, collapsed: false };
}

function imageBlock(id: string, children: BlockNode[] = []): BlockNode {
  return {
    id,
    type: "image",
    content: "assets/foto.png\ntexto debajo",
    imageAlt: "foto",
    children,
    collapsed: false,
  };
}

describe("indent/outdent con imágenes", () => {
  it("indenta un bloque imagen como hijo del hermano anterior", () => {
    const tree = [block("a", "A"), imageBlock("img")];

    const result = indentBlock(tree, "img");

    expect(result?.[0].children.map((child) => child.id)).toEqual(["img"]);
    expect(result?.[0].children[0].content).toBe("assets/foto.png\ntexto debajo");
    expect(tree[1].id).toBe("img"); // no muta el original
  });

  it("desindenta un bloque imagen y conserva su texto", () => {
    const tree = [block("a", "A", [imageBlock("img")])];

    const result = outdentBlock(tree, "img");

    expect(result?.map((node) => node.id)).toEqual(["a", "img"]);
    expect(result?.[1].type).toBe("image");
    expect(result?.[1].content).toBe("assets/foto.png\ntexto debajo");
  });

  it("indenta una selección que mezcla texto e imagen", () => {
    const tree = [block("a", "A"), imageBlock("img"), block("b", "B")];

    const result = indentBlocks(tree, new Set(["img", "b"]));

    expect(result?.[0].children.map((node) => node.id)).toEqual(["img", "b"]);
  });
});

describe("removeBlocks", () => {
  it("removes every selected root even when they are siblings", () => {
    const tree = [block("a", "A"), block("b", "B"), block("c", "C"), block("d", "D")];

    const result = removeBlocks(tree, new Set(["a", "b", "c", "d"]));

    expect(result).toHaveLength(1);
    expect(result[0].content).toBe("");
  });

  it("removes all selected siblings in the middle without skipping any", () => {
    const tree = [
      block("keep-1", "1"),
      block("remove-1", "2"),
      block("keep-2", "3"),
      block("remove-2", "4"),
      block("remove-3", "5"),
    ];

    const result = removeBlocks(tree, new Set(["remove-1", "remove-2", "remove-3"]));

    expect(result.map((node) => node.id)).toEqual(["keep-1", "keep-2"]);
  });

  it("removes selected roots and ignores their selected descendants", () => {
    const tree = [
      block("parent", "P", [block("child", "C"), block("grandchild", "G")]),
      block("sibling", "S"),
    ];

    const result = removeBlocks(tree, new Set(["parent", "child", "grandchild", "sibling"]));

    expect(result).toHaveLength(1);
    expect(result[0].content).toBe("");
  });

  it("does not mutate the original tree", () => {
    const tree = [block("a", "A"), block("b", "B")];

    removeBlocks(tree, new Set(["a"]));

    expect(tree).toHaveLength(2);
  });
});

describe("enterAtEnd", () => {
  it("creates a child on the first Enter when the current bullet has children", () => {
    const tree = [block("parent", "Parent", [block("child", "Child")])];

    const result = enterAtEnd(tree, "parent");

    expect(result).not.toBeNull();
    expect(result!.outdented).toBe(false);
    expect(result!.newTree[0].children?.map((node) => node.id)).toEqual([
      result!.newBlockId,
      "child",
    ]);
  });

  it("outdents an empty nested bullet on the second Enter", () => {
    const tree = [block("parent", "Parent", [block("child", "Child")])];
    const first = enterAtEnd(tree, "child")!;

    const second = enterAtEnd(first.newTree, first.newBlockId!)!;

    expect(second.outdented).toBe(true);
    expect(second.newBlockId).toBeNull();
    expect(second.newTree.map((node) => node.id)).toEqual(["parent", first.newBlockId]);
    expect(second.newTree[0].children?.map((node) => node.id)).toEqual(["child"]);
  });

  it("creates a sibling after the outdent on the third Enter", () => {
    const tree = [block("parent", "Parent", [block("child", "Child")])];
    const first = enterAtEnd(tree, "child")!;
    const second = enterAtEnd(first.newTree, first.newBlockId!)!;

    const third = enterAtEnd(second.newTree, first.newBlockId!, true)!;

    expect(third.outdented).toBe(false);
    expect(third.newTree.map((node) => node.id)).toEqual([
      "parent",
      first.newBlockId,
      third.newBlockId,
    ]);
  });

  it("does not outdent a root bullet or an empty bullet with children", () => {
    const rootResult = enterAtEnd([block("root", "")], "root")!;
    expect(rootResult.outdented).toBe(false);

    const withChildrenResult = enterAtEnd(
      [block("empty", "", [block("child", "Child")])],
      "empty"
    )!;
    expect(withChildrenResult.outdented).toBe(false);
  });

  it("does not outdent again when the caller marks the bullet as already outdented", () => {
    const tree = [block("parent", "Parent", [block("empty", "")])];

    const result = enterAtEnd(tree, "empty", true)!;

    expect(result.outdented).toBe(false);
    expect(result.newTree[0].children?.map((node) => node.id)).toEqual([
      "empty",
      result.newBlockId,
    ]);
  });
});

describe("splitBlock", () => {
  it("splits text and inserts the new block after the current one", () => {
    const tree = [block("a", "Hello world")];

    const result = splitBlock(tree, "a", 5);

    expect(result).not.toBeNull();
    expect(result!.newTree.map((node) => node.content)).toEqual(["Hello", " world"]);
  });

  it("moves the subbullets to the new sibling when pressing Enter at the start", () => {
    const tree = [block("parent", "Parent", [block("child-1", "One"), block("child-2", "Two")])];

    const result = splitBlock(tree, "parent", 0);

    expect(result).not.toBeNull();
    const [first, second] = result!.newTree;
    expect(first.id).toBe("parent");
    expect(first.content).toBe("");
    expect(first.children).toEqual([]);
    expect(second.id).toBe(result!.newBlockId);
    expect(second.content).toBe("Parent");
    expect(second.children.map((node) => node.content)).toEqual(["One", "Two"]);
    expect(getFlatVisibleBlocks(result!.newTree).map((node) => node.content)).toEqual([
      "",
      "Parent",
      "One",
      "Two",
    ]);
  });

  it("keeps the original block at the same level when splitting at the start", () => {
    const tree = [
      block("before", "Before"),
      block("parent", "Parent", [block("child", "Child")]),
      block("after", "After"),
    ];

    const result = splitBlock(tree, "parent", 0);

    expect(result!.newTree.map((node) => node.content)).toEqual(["Before", "", "Parent", "After"]);
    expect(result!.newTree[2].children.map((node) => node.id)).toEqual(["child"]);
  });

  it("unshifts the split remainder into the children when splitting in the middle", () => {
    const tree = [block("parent", "Parent", [block("child", "Child")])];

    const result = splitBlock(tree, "parent", 3);

    const [first] = result!.newTree;
    expect(first.content).toBe("Par");
    expect(first.children.map((node) => node.id)).toEqual([result!.newBlockId, "child"]);
    expect(first.children[0].content).toBe("ent");
  });
});

describe("insertar imagen en un bullet vacío", () => {
  it("sustituye el bullet vacío por el bloque de imagen", () => {
    const inserted = insertImageBlockAfter([block("b-empty", "")], "b-empty", "assets/x.png", "x");
    expect(inserted).not.toBeNull();
    const finalTree = removeBlock(inserted!.newTree, "b-empty");

    expect(finalTree).toHaveLength(1);
    expect(finalTree[0].type).toBe("image");
    expect(finalTree[0].content).toBe("assets/x.png");
  });

  it("conserva el bullet cuando tiene texto", () => {
    const inserted = insertImageBlockAfter([block("b-text", "Nota")], "b-text", "assets/x.png", "x");
    expect(inserted!.newTree).toHaveLength(2);
    expect(inserted!.newTree[0].content).toBe("Nota");
  });
});

describe("getHighestSelectedRoot", () => {
  it("elige el padre cuando se seleccionan padre e hijo", () => {
    const tree = [block("parent", "P", [block("child", "C", [block("grand", "G")])])];
    const selected = new Set(["parent", "child", "grand"]);

    expect(getHighestSelectedRoot(tree, selected)?.id).toBe("parent");
  });

  it("elige la rama más externa entre varias ramas disjuntas", () => {
    const tree = [
      block("deep", "D", [block("deep-child", "DC", [block("deep-grand", "DG")])]),
      block("shallow", "S", [block("shallow-child", "SC")]),
    ];

    expect(getHighestSelectedRoot(tree, new Set(["deep-grand", "shallow"]))?.id).toBe("shallow");
  });

  it("devuelve null si no hay selección", () => {
    expect(getHighestSelectedRoot([block("a", "A")], new Set())).toBeNull();
  });
});

describe("moveBlocksTo", () => {
  it("mueve varios bullets conservando su orden al soltarlos antes", () => {
    const tree = [block("a", "A"), block("b", "B"), block("target", "T"), block("z", "Z")];

    const result = moveBlocksTo(tree, new Set(["a", "b"]), "target", "before");

    expect(result?.map((node) => node.id)).toEqual(["a", "b", "target", "z"]);
  });

  it("conserva el orden al soltarlos después", () => {
    const tree = [block("z", "Z"), block("a", "A"), block("b", "B"), block("target", "T")];

    const result = moveBlocksTo(tree, new Set(["a", "b"]), "target", "after");

    expect(result?.map((node) => node.id)).toEqual(["z", "target", "a", "b"]);
  });

  it("mueve solo la raíz cuando se seleccionan padres e hijos", () => {
    const tree = [block("parent", "P", [block("child", "C")]), block("target", "T")];

    const result = moveBlocksTo(tree, new Set(["parent", "child"]), "target", "before");

    expect(result?.map((node) => node.id)).toEqual(["parent", "target"]);
    expect(result?.[0].children.map((node) => node.id)).toEqual(["child"]);
  });

  it("rechaza soltar un bloque dentro de su propio subárbol", () => {
    const tree = [block("parent", "P", [block("child", "C")])];

    expect(moveBlocksTo(tree, new Set(["parent"]), "child", "inside")).toBeNull();
  });
});

describe("expandAncestorsToBlock", () => {
  const withCollapse = (id: string, collapsed: boolean, children: BlockNode[] = []): BlockNode => ({
    id,
    type: "text",
    content: id,
    children,
    collapsed,
  });

  it("descolapsa los ancestros del objetivo", () => {
    const tree = [withCollapse("a", true, [withCollapse("b", true, [withCollapse("c", false)])])];
    expect(expandAncestorsToBlock(tree, "c")).toBe(true);
    expect(tree[0].collapsed).toBe(false);
    expect(tree[0].children[0].collapsed).toBe(false);
  });

  it("no cambia nada si ya está visible o no existe", () => {
    const tree = [withCollapse("a", false, [withCollapse("b", false)])];
    expect(expandAncestorsToBlock(tree, "b")).toBe(false);
    expect(expandAncestorsToBlock(tree, "zz")).toBe(false);
  });
});
