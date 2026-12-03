/**
 * Campos de texto plano delimitados por un separador.
 *
 * Los contratos de repasos y Pomodoro guardan líneas legibles, no JSON. Un
 * valor puede contener el separador o un salto de línea, así que se escapa con
 * barra invertida. `splitEscapedFields` conserva los escapes y cada campo se
 * desescapa después; así el separador real nunca se confunde con uno escapado.
 */

const SPECIAL = new Set(["\\", "|", "=", ";", "\n", "\r"]);

export function escapeField(value: string): string {
  let out = "";
  for (const char of value) {
    if (!SPECIAL.has(char)) {
      out += char;
      continue;
    }
    if (char === "\n") out += "\\n";
    else if (char === "\r") out += "\\r";
    else out += `\\${char}`;
  }
  return out;
}

export function unescapeField(value: string): string {
  let out = "";
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char !== "\\" || index + 1 >= value.length) {
      out += char;
      continue;
    }
    index += 1;
    const next = value[index];
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else out += next;
  }
  return out;
}

/** Divide por `separator` sin romper los separadores escapados. */
export function splitEscapedFields(text: string, separator: string): string[] {
  const parts: string[] = [];
  let current = "";
  let escaped = false;
  for (const char of text) {
    if (escaped) {
      current += `\\${char}`;
      escaped = false;
      continue;
    }
    if (char === "\\") {
      escaped = true;
      continue;
    }
    if (char === separator) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  if (escaped) current += "\\";
  parts.push(current);
  return parts;
}

export function joinEscapedFields(fields: readonly string[], separator: string): string {
  return fields.map(escapeField).join(separator);
}
