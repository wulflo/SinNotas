import { describe, expect, it } from "vitest";
import type { BlockNode, PageData } from "../types";
import {
  TEMPLATES_DIR,
  deleteCollectionValue,
  insertTemplateTree,
  isTemplatePage,
  listTemplatePages,
  removeTemplateCollection,
  renameCollectionValue,
  setTemplateCollection,
  templateCollection,
  templateCollectionPath,
  templateCollectionTree,
} from "./templates";

function block(id: string, content: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content, children, collapsed: false };
}

function page(title: string, path: string, overrides: Partial<PageData> = {}): PageData {
  return {
    id: `p-${title}`,
    title,
    path,
    frontmatter: [],
    blocks: [block(`b-${title}`, `Contenido de ${title}`)],
    ...overrides,
  };
}

describe("plantillas en la bóveda", () => {
  it("detecta las notas que viven bajo templates/", () => {
    expect(isTemplatePage(page("A", "templates/A.md"))).toBe(true);
    expect(isTemplatePage(page("B", "templates/sub/B.md"))).toBe(true);
    expect(isTemplatePage(page("C", "notes/C.md"))).toBe(false);
    expect(isTemplatePage(page("D", "templates.md"))).toBe(false);
    expect(isTemplatePage(page("E", "templates"))).toBe(false);
  });

  it("lee la colección del frontmatter", () => {
    const withCollection = page("A", "templates/A.md", {
      frontmatter: ["template-collection: Universidad"],
    });
    expect(templateCollection(withCollection)).toBe("Universidad");
    expect(templateCollection(page("B", "templates/B.md"))).toBeUndefined();
  });

  it("quita la colección sin dejar un YAML vacío", () => {
    expect(removeTemplateCollection(["template-collection: Universidad"])).toEqual([]);
    expect(
      removeTemplateCollection(["title: x", "template-collection: Universidad"])
    ).toEqual(["title: x"]);
  });

  it("lista solo plantillas, ordenadas alfabéticamente con números naturales", () => {
    const pages = [
      page("Nota 10", "templates/Nota 10.md"),
      page("normal", "notes/normal.md"),
      page("Nota 2", "templates/Nota 2.md"),
      page("alfa", "templates/alfa.md"),
    ];
    expect(listTemplatePages(pages).map((item) => item.title)).toEqual([
      "alfa",
      "Nota 2",
      "Nota 10",
    ]);
  });

  it("exporta el nombre canónico de la carpeta", () => {
    expect(TEMPLATES_DIR).toBe("templates");
  });
});

describe("colecciones de plantillas", () => {
  const template = (title: string, collection?: string): PageData =>
    page(title, `templates/${title}.md`, {
      frontmatter: collection ? [`template-collection: ${collection}`] : [],
    });

  it("construye el árbol con subcolecciones y totales por subárbol", () => {
    const tree = templateCollectionTree([
      template("A", "Universidad/Matemáticas"),
      template("B", "Universidad/Matemáticas/Álgebra"),
      template("C", "Universidad"),
      template("D", "Trabajo"),
      template("E"),
    ]);
    expect(
      tree.map((node) => [node.path, node.depth, node.templates.length, node.total])
    ).toEqual([
      ["Trabajo", 0, 1, 1],
      ["Universidad", 0, 1, 3],
      ["Universidad/Matemáticas", 1, 1, 2],
      ["Universidad/Matemáticas/Álgebra", 2, 1, 1],
    ]);
    expect(templateCollectionPath(template("A", "A/B"))).toEqual(["A", "B"]);
    expect(templateCollectionPath(template("E"))).toEqual([]);
  });

  it("renombra una colección y sus subcolecciones", () => {
    expect(renameCollectionValue("A", "A", "X")).toBe("X");
    expect(renameCollectionValue("A/B", "A", "X")).toBe("X/B");
    expect(renameCollectionValue("B", "A", "X")).toBeNull();
    expect(renameCollectionValue(undefined, "A", "X")).toBeNull();
  });

  it("borra una colección promoviendo subcolecciones, sin tocar plantillas", () => {
    expect(deleteCollectionValue("A", "A")).toBe("");
    expect(deleteCollectionValue("A/B", "A")).toBe("B");
    expect(deleteCollectionValue("B", "A")).toBeNull();
  });

  it("escribe y quita la colección en el frontmatter", () => {
    const pageData = page("A", "templates/A.md");
    setTemplateCollection(pageData, "Universidad/Matemáticas");
    expect(pageData.frontmatter).toEqual(["template-collection: Universidad/Matemáticas"]);
    setTemplateCollection(pageData, "");
    expect(pageData.frontmatter).toEqual([]);
  });

  it("descarta un YAML vacío «{}» antes de escribir la colección", () => {
    const pageData = page("A", "templates/A.md", { frontmatter: ["{}"] });
    setTemplateCollection(pageData, "Sesión/Prueba");
    expect(pageData.frontmatter).toEqual(["template-collection: Sesión/Prueba"]);
    expect(templateCollection(pageData)).toBe("Sesión/Prueba");
  });
});

describe("insertTemplateTree", () => {
  const template: BlockNode[] = [
    block("t-1", "Título de la plantilla", [
      block("t-2", "Hijo", [block("t-3", "Nieto")]),
      block("t-4", "Otro hijo"),
    ]),
  ];

  it("reemplaza un bullet vacío y conserva la jerarquía", () => {
    const tree = [block("b-1", "Antes"), block("b-2", ""), block("b-5", "Después")];
    const result = insertTemplateTree(tree, "b-2", template)!;
    expect(result).not.toBeNull();
    const inserted = result.blocks[1];
    expect(inserted.content).toBe("Título de la plantilla");
    expect(inserted.children.map((child) => child.content)).toEqual(["Hijo", "Otro hijo"]);
    expect(inserted.children[0].children[0].content).toBe("Nieto");
    expect(result.blocks).toHaveLength(3);
    expect(result.blocks[2].content).toBe("Después");
    // El destino se conserva como referencia y el cursor va al último insertado.
    expect(result.targetId).toBe("b-2");
    expect(result.cursorId).toBe(inserted.children[1].id);
  });

  it("inserta debajo cuando el bullet destino tiene contenido", () => {
    const tree = [block("b-1", "Texto", [block("b-1-h", "Hijo existente")])];
    const result = insertTemplateTree(tree, "b-1", template)!;
    expect(result.blocks).toHaveLength(2);
    expect(result.blocks[0].content).toBe("Texto");
    expect(result.blocks[0].children[0].content).toBe("Hijo existente");
    expect(result.blocks[1].content).toBe("Título de la plantilla");
  });

  it("regenera todos los ids para no chocar con la nota destino", () => {
    const tree = [block("b-1", ""), block("t-1", "Ya existía")];
    const result = insertTemplateTree(tree, "b-1", template)!;
    const ids = new Set<string>();
    const walk = (nodes: BlockNode[]): void => {
      for (const node of nodes) {
        expect(ids.has(node.id)).toBe(false);
        ids.add(node.id);
        walk(node.children);
      }
    };
    walk(result.blocks);
    // La raíz insertada no reutiliza los ids originales de la plantilla.
    const insertedRoot = result.blocks[0];
    expect(["t-1", "t-2", "t-3", "t-4"]).not.toContain(insertedRoot.id);
    expect(["t-1", "t-2", "t-3", "t-4"]).not.toContain(insertedRoot.children[0].id);
  });

  it("devuelve null si el destino no existe o la plantilla está vacía", () => {
    expect(insertTemplateTree([block("b-1", "")], "b-9", template)).toBeNull();
    expect(insertTemplateTree([block("b-1", "")], "b-1", [])).toBeNull();
  });
});
