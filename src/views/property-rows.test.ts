import { describe, expect, it } from "vitest";
import { parseDocument } from "yaml";
import {
  checkboxValue,
  isCheckboxValue,
  mergePropertyRowsIntoYaml,
  parseYamlScalar,
  propertyRowsFromYaml,
  yamlFromPropertyRows,
} from "./property-rows";

describe("property-rows", () => {
  it("decodifica escalares citados sin comillas ni barras", () => {
    expect(parseYamlScalar("5")).toBe("5");
    expect(parseYamlScalar('"5"')).toBe("5");
    // Valores que acumularon escapes al guardarse se curan.
    expect(parseYamlScalar('"\\"5\\""')).toBe("5");
    expect(parseYamlScalar("'hola'")).toBe("hola");
    expect(parseYamlScalar('"a\\nb"')).toBe("a\nb");
    expect(parseYamlScalar("")).toBe("");
  });

  it("reconoce valores de casilla en sus variantes", () => {
    expect(isCheckboxValue("yes")).toBe(true);
    expect(isCheckboxValue("TRUE")).toBe(true);
    expect(isCheckboxValue("0")).toBe(true);
    // Vacío no es casilla: una fila nueva se edita como texto.
    expect(isCheckboxValue("")).toBe(false);
    expect(isCheckboxValue("leyendo")).toBe(false);
    expect(checkboxValue(true)).toBe("yes");
    expect(checkboxValue(false)).toBe("no");
  });

  it("parsea solo escalares de primer nivel e infiere el tipo", () => {
    const rows = propertyRowsFromYaml([
      "# comentario",
      "estado: leyendo",
      "revisado: yes",
      "tags:",
      "  - estudio",
      "vacía:",
    ]);
    expect(rows).toEqual([
      { key: "estado", value: "leyendo", type: "text" },
      { key: "revisado", value: "yes", type: "checkbox" },
      { key: "vacía", value: "", type: "text" },
    ]);
  });

  it("fusiona filas sobre el YAML conservando lo anidado", () => {
    const merged = mergePropertyRowsIntoYaml(
      ["tags:", "  - estudio", "estado: leyendo", "autor: Ada"],
      [
        { key: "estado", value: "hecho", type: "text" },
        { key: "revisado", value: "yes", type: "checkbox" },
      ]
    );
    const joined = merged.join("\n");
    expect(joined).toContain("- estudio");
    expect(merged).toContain("estado: hecho");
    expect(merged).toContain("revisado: yes");
    // La fila quitada desaparece del YAML editable.
    expect(merged).not.toContain("autor: Ada");
  });

  it("cita los valores que romperían el YAML", () => {
    const merged = mergePropertyRowsIntoYaml([], [
      { key: "titulo", value: "a: b # c", type: "text" },
    ]);
    expect(parseDocument(merged.join("\n")).toJS()).toEqual({ titulo: "a: b # c" });
  });

  it("serializa normalizando casillas, sin claves vacías ni duplicadas", () => {
    const lines = yamlFromPropertyRows([
      { key: " estado ", value: "leyendo", type: "text" },
      { key: "revisado", value: "true", type: "checkbox" },
      { key: "revisado", value: "no", type: "checkbox" },
      { key: "", value: "x", type: "text" },
      { key: "vacía", value: "", type: "text" },
    ]);
    expect(lines).toEqual(["estado: leyendo", "revisado: yes", "vacía:"]);
  });

  it("ida y vuelta conserva claves y valores escalares", () => {
    const original = ["estado: leyendo", "autor: Ada"];
    expect(yamlFromPropertyRows(propertyRowsFromYaml(original))).toEqual(original);
  });
});
