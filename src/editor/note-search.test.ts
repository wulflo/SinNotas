import { describe, expect, it } from "vitest";
import type { BlockNode } from "../types";
import { findFoldedRanges, findMatchesInBlocks, replaceMatchesInBlocks } from "./note-search";

function text(id: string, content: string, children: BlockNode[] = []): BlockNode {
  return { id, type: "text", content, children };
}

describe("note-search - rangos plegados", () => {
  it("encuentra mayúsculas y acentos conservando los offsets originales", () => {
    const textValue = "La Página tiene una página más";
    const ranges = findFoldedRanges(textValue, "pagina");
    expect(ranges).toHaveLength(2);
    expect(textValue.slice(ranges[0].start, ranges[0].end)).toBe("Página");
    expect(textValue.slice(ranges[1].start, ranges[1].end)).toBe("página");
  });

  it("devuelve todas las apariciones de una consulta vacía como ninguna", () => {
    expect(findFoldedRanges("texto", "  ")).toEqual([]);
  });
});

describe("note-search - coincidencias por bloque", () => {
  it("recorre hijos en orden y conserva el bloque de cada coincidencia", () => {
    const blocks = [
      text("b1", "Hola mundo", [text("b2", "otro mundo")]),
      text("b3", "sin coincidencia"),
    ];
    const matches = findMatchesInBlocks(blocks, "MUNDO");
    expect(matches.map((match) => match.blockId)).toEqual(["b1", "b2"]);
  });

  it("ignora propiedades y no busca dentro de imágenes", () => {
    const blocks: BlockNode[] = [
      text("b1", "Texto visible\npriority:: buscar"),
      { id: "img", type: "image", content: "buscar.png", children: [] },
    ];
    const matches = findMatchesInBlocks(blocks, "buscar");
    expect(matches).toEqual([]);
  });

  it("encuentra en bullets colapsados para poder expandirlos al navegar", () => {
    const parent = text("parent", "Padre", [text("child", "aguja escondida")]);
    parent.collapsed = true;
    expect(findMatchesInBlocks([parent], "aguja")).toEqual([
      { blockId: "child", start: 0, end: 5 },
    ]);
  });
});

describe("opciones de búsqueda", () => {
  const blocks = [
    { id: "b1", type: "text" as const, content: "Mundo mundo MUNDO mundial", children: [] },
  ];

  it("caseSensitive exige la misma caja", () => {
    expect(findMatchesInBlocks(blocks, "MUNDO")).toHaveLength(3);
    expect(findMatchesInBlocks(blocks, "MUNDO", { caseSensitive: true })).toHaveLength(1);
    expect(findMatchesInBlocks(blocks, "mundo", { caseSensitive: true })).toHaveLength(1);
  });

  it("wholeWord descarta coincidencias dentro de otra palabra", () => {
    expect(findMatchesInBlocks(blocks, "mundial")).toHaveLength(1);
    expect(findMatchesInBlocks(blocks, "mund")).toHaveLength(4);
    // «mund» siempre está dentro de una palabra: wholeWord no deja ninguna.
    expect(findMatchesInBlocks(blocks, "mund", { wholeWord: true })).toHaveLength(0);
    expect(findMatchesInBlocks(blocks, "mundo", { wholeWord: true })).toHaveLength(3);
  });
});

describe("replaceMatchesInBlocks", () => {
  const block = (id: string, content: string): BlockNode => ({
    id,
    type: "text",
    content,
    children: [],
  });

  it("reemplaza varias coincidencias del mismo bloque sin desplazar offsets", () => {
    const blocks = [block("b1", "uno dos uno")];
    const matches = findMatchesInBlocks(blocks, "uno");
    const result = replaceMatchesInBlocks(blocks, matches, "UNO");
    expect(result.replaced).toBe(2);
    expect(result.blocks[0].content).toBe("UNO dos UNO");
    // El original no se muta.
    expect(blocks[0].content).toBe("uno dos uno");
  });

  it("conserva las propiedades del bloque", () => {
    const blocks = [block("b1", "Pregunta #card\ncard-s:: 1.2\ncard-d:: 5")];
    const matches = findMatchesInBlocks(blocks, "Pregunta");
    const result = replaceMatchesInBlocks(blocks, matches, "Respuesta");
    expect(result.blocks[0].content).toBe(
      "Respuesta #card\ncard-s:: 1.2\ncard-d:: 5"
    );
  });

  it("trata el reemplazo como texto literal y descarta rangos fuera de rango", () => {
    const blocks = [block("b1", "abc")];
    const result = replaceMatchesInBlocks(
      blocks,
      [
        { blockId: "b1", start: 0, end: 3 },
        { blockId: "b1", start: 8, end: 9 },
        { blockId: "b-no-existe", start: 0, end: 1 },
      ],
      "$&"
    );
    expect(result.replaced).toBe(1);
    expect(result.blocks[0].content).toBe("$&");
  });
});
