import { describe, expect, it } from "vitest";
import type { BlockNode, PageData } from "../types";
import { runQuery } from "./query-results";

function block(content: string, id = "b"): BlockNode {
  return { id, type: "text", content, children: [] };
}

function page(title: string, contents: string[] = []): PageData {
  return {
    id: `p-${title}`,
    title,
    path: `pages/${title}.md`,
    blocks: contents.map((content, index) => block(content, `${title}-${index}`)),
  };
}

describe("runQuery", () => {
  const pages = [
    page("Alpha", ["#tema nota uno", "texto con [[Beta]]"]),
    page("Beta", ["#tema nota dos", "sin coincidencia"]),
    page("Gamma", ["otra nota"]),
  ];

  it("respeta el límite aunque haya muchas notas coincidentes", () => {
    const many = Array.from({ length: 500 }, (_value, index) => page(`Nota ${index}`, ["#tema"]));
    const results = runQuery(many, "query tag:tema", 10);
    expect(results).toHaveLength(10);
  });

  it("dedupe por título: el match del título gana y no se repite con el bloque", () => {
    const results = runQuery(pages, "query Alpha", 10);
    expect(results).toEqual([{ title: "Alpha" }]);
  });

  it("link: devuelve una sola tarjeta por nota", () => {
    const results = runQuery(pages, "query link:Beta", 10);
    expect(results).toEqual([{ title: "Alpha" }]);
  });

  it("tag: muestra el snippet visible sin el prefijo de tarea", () => {
    const results = runQuery([page("Tareas", ["TODO #tema hacer esto"])], "query tag:tema", 10);
    expect(results).toEqual([{ title: "Tareas", snippet: "#tema hacer esto" }]);
  });

  it("devuelve vacío cuando no hay coincidencias", () => {
    expect(runQuery(pages, "query inexistente", 10)).toEqual([]);
  });
});
