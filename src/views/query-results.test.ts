import { describe, expect, it } from "vitest";
import type { BlockNode, PageData } from "../types";
import { describeQuery, runQuery } from "./query-results";

function block(content: string, id = "b"): BlockNode {
  return { id, type: "text", content, children: [] };
}

function page(title: string, contents: string[] = [], frontmatter: string[] = []): PageData {
  return {
    id: `p-${title}`,
    title,
    path: `pages/${title}.md`,
    frontmatter,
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

  it("no vuelca la bóveda entera cuando la consulta está vacía", () => {
    expect(runQuery(pages, "query ", 10)).toEqual([]);
    // «search» es el marcador por defecto del comando: cuenta como vacío.
    expect(runQuery(pages, "query search", 10)).toEqual([]);
  });

  it("resume la sintaxis para la cabecera del bloque", () => {
    expect(describeQuery("prop:estado=leyendo")).toEqual({
      kind: "property",
      key: "estado",
      value: "leyendo",
    });
    expect(describeQuery("prop:revisado=")).toEqual({ kind: "property", key: "revisado", value: "" });
    expect(describeQuery("link:Beta")).toEqual({ kind: "link", text: "Beta" });
    expect(describeQuery("tag:tema")).toEqual({ kind: "tag", text: "tema" });
    expect(describeQuery("Rust")).toEqual({ kind: "title", text: "Rust" });
    expect(describeQuery("  ")).toEqual({ kind: "empty" });
  });

  it("prop: filtra por propiedad YAML exacta o por existencia", () => {
    const withProps = [
      page("A", [], ["estado: leyendo", "revisado: yes"]),
      page("B", [], ["estado: hecho"]),
      page("C", [], []),
    ];
    expect(runQuery(withProps, "query prop:estado=leyendo", 10).map((item) => item.title))
      .toEqual(["A"]);
    // Checklist: el valor yes se consulta igual que cualquier otro.
    expect(runQuery(withProps, "query prop:revisado=yes", 10).map((item) => item.title))
      .toEqual(["A"]);
    // Sin valor: solo las notas que tienen la propiedad no vacía.
    expect(runQuery(withProps, "query prop:estado", 10).map((item) => item.title))
      .toEqual(["A", "B"]);
    expect(runQuery(withProps, "query prop:otra", 10)).toEqual([]);
  });
});
