import { describe, expect, it } from "vitest";
import { parseDocument } from "yaml";
import {
  checkboxValue,
  isCheckboxChecked,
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

  it("reconoce valores de casilla en sus variantes, sin confundir números", () => {
    expect(isCheckboxValue("yes")).toBe(true);
    expect(isCheckboxValue("TRUE")).toBe(true);
    expect(isCheckboxValue("no")).toBe(true);
    expect(isCheckboxValue("sí")).toBe(true);
    // 0 y 1 son números legítimos (hábitos de tipo «Número»), no booleanos.
    expect(isCheckboxValue("0")).toBe(false);
    expect(isCheckboxValue("1")).toBe(false);
    // Vacío no es casilla: una fila nueva se edita como texto.
    expect(isCheckboxValue("")).toBe(false);
    expect(isCheckboxValue("leyendo")).toBe(false);
    expect(checkboxValue(true)).toBe("yes");
    expect(checkboxValue(false)).toBe("no");
  });

  it("mantiene compatibilidad con casillas antiguas escritas como 1/0", () => {
    expect(isCheckboxChecked("1")).toBe(true);
    expect(isCheckboxChecked("0")).toBe(false);
    expect(checkboxValue(isCheckboxChecked("1"))).toBe("yes");
    expect(checkboxValue(isCheckboxChecked("0"))).toBe("no");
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

  it("no convierte propiedades numéricas 0/1 en casillas al reconstruir el panel", () => {
    const yaml = ["ejercicio: 0", "meditación: 2", "lectura: 1", "agua: 5"];
    const rows = propertyRowsFromYaml(yaml);
    expect(rows).toEqual([
      { key: "ejercicio", value: "0", type: "text" },
      { key: "meditación", value: "2", type: "text" },
      { key: "lectura", value: "1", type: "text" },
      { key: "agua", value: "5", type: "text" },
    ]);
    expect(yamlFromPropertyRows(rows)).toEqual(yaml);
    const merged = mergePropertyRowsIntoYaml(yaml, rows);
    expect(parseDocument(merged.join("\n")).toJS()).toEqual({
      ejercicio: "0",
      meditación: "2",
      lectura: "1",
      agua: "5",
    });
    expect(propertyRowsFromYaml(merged)).toEqual(rows);
  });

  it("respeta el tipo configurado de los hábitos por encima de la inferencia", () => {
    const configured = new Map([
      ["ejercicio", "text" as const],
      ["lectura", "checkbox" as const],
    ]);
    expect(propertyRowsFromYaml(["ejercicio: 1", "lectura: 0"], configured)).toEqual([
      { key: "ejercicio", value: "1", type: "text" },
      { key: "lectura", value: "0", type: "checkbox" },
    ]);
    // Una casilla configurada con un número que no es 0/1 se conserva como
    // texto para no sobrescribirlo con yes/no al guardar.
    expect(propertyRowsFromYaml(["lectura: 3", "lectura2: 5"],
      new Map([["lectura", "checkbox" as const], ["lectura2", "checkbox" as const]])))
      .toEqual([
        { key: "lectura", value: "3", type: "text" },
        { key: "lectura2", value: "5", type: "text" },
      ]);
    // Una casilla configurada sin valor sigue siendo texto hasta el primer dato.
    expect(propertyRowsFromYaml(["lectura:"], configured)).toEqual([
      { key: "lectura", value: "", type: "text" },
    ]);
  });
});
