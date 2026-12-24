/**
 * Modelo de las filas gráficas de propiedades de una nota.
 *
 * Solo dos tipos, como en la UI: texto libre y casilla. Las filas son la
 * fuente de verdad del editor gráfico y se serializan a líneas YAML.
 */

import { updateAllPagesYamlProperty } from "./all-pages-properties";

export type PropertyRowType = "text" | "checkbox";

export interface PropertyRow {
  key: string;
  value: string;
  type: PropertyRowType;
}

const TRUE_VALUES = new Set(["yes", "true", "x", "si", "sí"]);
const FALSE_VALUES = new Set(["no", "false"]);

/**
 * ¿El valor representa una casilla? Solo booleanos explícitos: `0` y `1` son
 * también números legítimos (p. ej. hábitos de tipo «Número») y no deben
 * convertirse en casilla al reconstruir el panel. Un valor vacío o texto libre
 * se edita como texto (evita conversiones que borrarían la propiedad).
 */
export function isCheckboxValue(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return TRUE_VALUES.has(normalized) || FALSE_VALUES.has(normalized);
}

export function isCheckboxChecked(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  // Compatibilidad con casillas antiguas guardadas como 1/0.
  return TRUE_VALUES.has(normalized) || normalized === "1";
}

/** Tipos declarados explícitamente (p. ej. hábitos), por clave en minúsculas. */
export type ConfiguredPropertyTypes = ReadonlyMap<string, PropertyRowType>;

function rowType(value: string, configured?: PropertyRowType): PropertyRowType {
  const normalized = value.trim().toLowerCase();
  if (configured === "text") return "text";
  // Una casilla declarada solo se aplica a valores booleanos (incluidos 1/0
  // históricos): un número como 3 o 5 se conserva como texto en vez de
  // sobrescribirse con yes/no al guardar.
  if (configured === "checkbox" && normalized) {
    return isCheckboxValue(value) || normalized === "0" || normalized === "1"
      ? "checkbox"
      : "text";
  }
  return isCheckboxValue(value) ? "checkbox" : "text";
}

/** Valor canónico que escribe una casilla. */
export function checkboxValue(checked: boolean): string {
  return checked ? "yes" : "no";
}

/**
 * Decodifica un escalar YAML citado para editarlo sin comillas ni barras.
 * Repite la decodificación (máx. 3) para curar valores que se citaron varias
 * veces al guardarse (`"\"5\""` → `5`).
 */
export function parseYamlScalar(raw: string): string {
  let value = raw.trim();
  for (let round = 0; round < 3; round += 1) {
    let next = value;
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      try {
        next = JSON.parse(value) as string;
      } catch {
        next = value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
      }
    } else if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) {
      next = value.slice(1, -1).replace(/''/g, "'");
    }
    if (next === value) break;
    value = next;
  }
  return value;
}

/**
 * Convierte líneas YAML en filas editables: solo claves de primer nivel con
 * valor escalar. Las claves anidadas o multilínea se dejan fuera (se
 * conservan intactas al guardar).
 */
export function propertyRowsFromYaml(
  lines: readonly string[],
  configuredTypes?: ConfiguredPropertyTypes
): PropertyRow[] {
  const rows: PropertyRow[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line.trim() || line.trimStart().startsWith("#") || /^\s/.test(line)) continue;
    const match = line.match(/^([^:\s][^:]*?):(?:\s+(.*))?$/);
    if (!match) continue;
    // Si debajo hay líneas indentadas, el valor no es escalar: no es fila.
    if (index + 1 < lines.length && /^\s+\S/.test(lines[index + 1])) continue;
    const key = match[1].trim();
    if (!key) continue;
    const value = parseYamlScalar(match[2] ?? "");
    rows.push({
      key,
      value,
      type: rowType(value, configuredTypes?.get(key.toLowerCase())),
    });
  }
  return rows;
}

/** Claves de primer nivel que no son filas editables (anidadas/multilínea). */
function lockedTopLevelKeys(lines: readonly string[]): Set<string> {
  const locked = new Set<string>();
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^([^:\s][^:]*?):/);
    if (!match) continue;
    if (index + 1 < lines.length && /^\s+\S/.test(lines[index + 1])) {
      locked.add(match[1].trim());
    }
  }
  return locked;
}

/**
 * Aplica las filas sobre el YAML original: las claves editables que ya no
 * están se eliminan, las filas se actualizan y todo lo anidado se conserva
 * intacto. Cada escritura pasa por `updateAllPagesYamlProperty`, que cita los
 * valores como YAML válido.
 */
export function mergePropertyRowsIntoYaml(
  original: readonly string[],
  rows: readonly PropertyRow[]
): string[] {
  const locked = lockedTopLevelKeys(original);
  let lines = [...original];
  for (const row of propertyRowsFromYaml(original)) {
    if (!rows.some((candidate) => candidate.key.trim() === row.key)) {
      lines = updateAllPagesYamlProperty(lines, row.key, "");
    }
  }
  for (const row of rows) {
    const key = row.key.trim();
    if (!key || locked.has(key)) continue;
    const value = row.type === "checkbox"
      ? checkboxValue(isCheckboxChecked(row.value))
      : row.value;
    lines = updateAllPagesYamlProperty(lines, key, value);
  }
  return lines;
}

/** Serializa las filas a líneas YAML, descartando claves vacías. */
export function yamlFromPropertyRows(rows: readonly PropertyRow[]): string[] {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = row.key.trim();
    if (!key || /[\r\n]/.test(key) || seen.has(key)) continue;
    seen.add(key);
    const value = row.type === "checkbox"
      ? checkboxValue(isCheckboxChecked(row.value))
      : row.value.trim();
    lines.push(value ? `${key}: ${value}` : `${key}:`);
  }
  return lines;
}
