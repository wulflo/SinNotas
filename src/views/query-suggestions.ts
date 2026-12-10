/**
 * Sugerencias gráficas para los bloques `{{query …}}` del editor.
 *
 * La sintaxis no cambia (`prop:clave=valor`, `link:Título`, texto libre): este
 * módulo solo decide qué ofrecer mientras se escribe. Es lógica pura para
 * probarla sin DOM; el menú vive en `desktop.ts`.
 */

export type QuerySuggestionKind =
  | "title"
  | "property"
  | "value"
  | "link"
  | "starter";

export interface QuerySuggestion {
  /** Texto visible en el menú. */
  label: string;
  /** Texto que sustituye al token actual. */
  insert: string;
  kind: QuerySuggestionKind;
  /** Detalle opcional (p. ej. la clave de una propiedad). */
  hint?: string;
}

export interface QuerySuggestionSources {
  titles: readonly string[];
  propertyKeys: readonly string[];
  propertyValues(key: string): readonly string[];
}

export interface QueryToken {
  /** Texto del token en curso (sin espacios). */
  token: string;
  /** Índice absoluto en el bloque donde empieza el token. */
  start: number;
}

const QUERY_OPEN = /\{\{query\b/gi;

/**
 * Detecta el token de la query abierta antes del caret.
 * Devuelve `null` si no hay `{{query` abierta (sin `}}` de por medio).
 */
export function queryTokenBeforeCaret(textBeforeCaret: string): QueryToken | null {
  let last: RegExpExecArray | null = null;
  QUERY_OPEN.lastIndex = 0;
  for (let match = QUERY_OPEN.exec(textBeforeCaret); match; match = QUERY_OPEN.exec(textBeforeCaret)) {
    last = match;
  }
  if (!last) return null;
  const afterOpen = last.index + last[0].length;
  if (textBeforeCaret.indexOf("}}", afterOpen) !== -1) return null;
  const queryText = textBeforeCaret.slice(afterOpen);
  const space = queryText.lastIndexOf(" ");
  const start = afterOpen + space + 1;
  return { token: textBeforeCaret.slice(start), start };
}

function matches(value: string, query: string): boolean {
  return value.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

/** Coincidencias con prefijo primero y, dentro de cada grupo, el orden original. */
function prioritize(values: readonly string[], query: string): string[] {
  if (!query) return [...values];
  const lower = query.toLocaleLowerCase();
  const prefix: string[] = [];
  const rest: string[] = [];
  for (const value of values) {
    const normalized = value.toLocaleLowerCase();
    if (!normalized.includes(lower)) continue;
    (normalized.startsWith(lower) ? prefix : rest).push(value);
  }
  return [...prefix, ...rest];
}

/** Sugerencias del token actual, acotadas y ordenadas por relevancia. */
export function buildQuerySuggestions(
  token: string,
  sources: QuerySuggestionSources,
  limit = 8
): QuerySuggestion[] {
  const results: QuerySuggestion[] = [];
  const add = (suggestion: QuerySuggestion): void => {
    if (results.length < limit) results.push(suggestion);
  };

  if (/^prop:/i.test(token)) {
    const rest = token.slice(5);
    const equals = rest.indexOf("=");
    if (equals === -1) {
      for (const key of prioritize(sources.propertyKeys, rest)) {
        if (!matches(key, rest)) continue;
        add({ label: key, insert: `prop:${key}=`, kind: "property" });
      }
    } else {
      const key = rest.slice(0, equals);
      const valueQuery = rest.slice(equals + 1);
      for (const value of prioritize(sources.propertyValues(key), valueQuery)) {
        add({ label: value, insert: `prop:${key}=${value}`, kind: "value", hint: key });
      }
    }
    return results;
  }

  if (/^link:/i.test(token)) {
    const rest = token.slice(5);
    for (const title of prioritize(sources.titles, rest)) {
      add({ label: title, insert: `link:${title}`, kind: "link" });
    }
    return results;
  }

  // Token vacío o texto libre: atajos al empezar y títulos que coincidan.
  if (!token.trim()) {
    add({ label: "prop:", insert: "prop:", kind: "starter" });
    add({ label: "link:", insert: "link:", kind: "starter" });
  }
  for (const title of prioritize(sources.titles, token)) {
    add({ label: title, insert: title, kind: "title" });
  }
  return results;
}
