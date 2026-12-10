import { describe, expect, it } from "vitest";
import { buildQuerySuggestions, queryTokenBeforeCaret } from "./query-suggestions";

const sources = {
  titles: ["Anatomía", "Rust Core", "Diario 2 dic 2026"],
  propertyKeys: ["estado", "revisado", "autor"],
  propertyValues: (key: string) =>
    key === "estado" ? ["hecho", "leyendo"] : key === "revisado" ? ["no", "yes"] : [],
};

describe("queryTokenBeforeCaret", () => {
  it("detecta el token en curso dentro de una query abierta", () => {
    expect(queryTokenBeforeCaret("{{query prop:est")).toEqual({
      token: "prop:est",
      start: 8,
    });
    expect(queryTokenBeforeCaret("{{query Rust")).toEqual({ token: "Rust", start: 8 });
    expect(queryTokenBeforeCaret("{{query ")).toEqual({ token: "", start: 8 });
  });

  it("ignora queries ya cerradas o texto sin query", () => {
    expect(queryTokenBeforeCaret("{{query prop:estado=leyendo}}")).toBeNull();
    expect(queryTokenBeforeCaret("texto normal prop:est")).toBeNull();
  });

  it("usa la última query abierta del bloque", () => {
    expect(queryTokenBeforeCaret("{{query A}} y {{query B")).toEqual({
      token: "B",
      start: 22,
    });
  });
});

describe("buildQuerySuggestions", () => {
  it("sugiere claves de propiedad y añade el '='", () => {
    expect(buildQuerySuggestions("prop:est", sources)).toEqual([
      { label: "estado", insert: "prop:estado=", kind: "property" },
    ]);
  });

  it("sugiere valores de la propiedad elegida", () => {
    expect(buildQuerySuggestions("prop:estado=", sources)).toEqual([
      { label: "hecho", insert: "prop:estado=hecho", kind: "value", hint: "estado" },
      { label: "leyendo", insert: "prop:estado=leyendo", kind: "value", hint: "estado" },
    ]);
    expect(buildQuerySuggestions("prop:revisado=y", sources)[0]).toMatchObject({
      insert: "prop:revisado=yes",
    });
  });

  it("sugiere títulos y atajos para el texto libre", () => {
    expect(buildQuerySuggestions("", sources).map((item) => item.insert)).toEqual([
      "prop:",
      "link:",
      "Anatomía",
      "Rust Core",
      "Diario 2 dic 2026",
    ]);
    expect(buildQuerySuggestions("rust", sources)).toEqual([
      { label: "Rust Core", insert: "Rust Core", kind: "title" },
    ]);
    expect(buildQuerySuggestions("link:dia", sources)).toEqual([
      { label: "Diario 2 dic 2026", insert: "link:Diario 2 dic 2026", kind: "link" },
    ]);
  });

  it("prioriza coincidencias por prefijo", () => {
    const ranked = {
      titles: ["Estructura", "Texto", "Examen"],
      propertyKeys: [],
      propertyValues: () => [],
    };
    expect(buildQuerySuggestions("ex", ranked).map((item) => item.label)).toEqual([
      "Examen",
      "Texto",
    ]);
  });

  it("devuelve vacío si no hay coincidencias y respeta el límite", () => {
    expect(buildQuerySuggestions("prop:zzz", sources)).toEqual([]);
    expect(buildQuerySuggestions("", sources, 2)).toHaveLength(2);
  });
});
