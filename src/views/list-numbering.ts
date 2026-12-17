/**
 * Alternancia entre bullets clásicos y listas indentadas numeradas.
 *
 * El marcador de cada bloque es su ruta jerárquica («1.», «1.2.a.») y el tipo
 * alterna por nivel: número, número, letra, letra y se repite.
 */
import type { BlockNode } from "../types";

export type ListMarkerStyle = "bullets" | "ordered";

export const LIST_MARKER_STORAGE_KEY = "sinnotas-list-marker-style";

/** Tipo de marcador por nivel (se repite cada 4): número, número, letra, letra. */
const MARKER_CYCLE = ["number", "number", "letter", "letter"] as const;

export function readListMarkerStyle(): ListMarkerStyle {
  try {
    return localStorage.getItem(LIST_MARKER_STORAGE_KEY) === "ordered" ? "ordered" : "bullets";
  } catch {
    return "bullets";
  }
}

export function writeListMarkerStyle(style: ListMarkerStyle): void {
  try {
    localStorage.setItem(LIST_MARKER_STORAGE_KEY, style);
  } catch {
    // Sin almacenamiento disponible: el modo dura la sesión.
  }
}

/** Letras de lista: 1 → a, 26 → z, 27 → aa (estilo hoja de cálculo). */
export function listLetter(value: number): string {
  let remaining = Math.max(1, Math.floor(value));
  let label = "";
  while (remaining > 0) {
    const rest = (remaining - 1) % 26;
    label = String.fromCharCode(97 + rest) + label;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return label;
}

/**
 * Marcador de cada bloque: ruta de contadores de sus ancestros con el tipo que
 * toca por nivel. Solo los dos primeros niveles se separan con puntos para
 * ahorrar espacio; el resto se concatena y no hay punto final. Ej.: «1»,
 * «1.2», «1.2a», «1.2aa1».
 */
export function listNumberingLabels(blocks: readonly BlockNode[]): Map<string, string> {
  const labels = new Map<string, string>();
  const walk = (nodes: readonly BlockNode[], path: readonly string[], depth: number): void => {
    const style = MARKER_CYCLE[depth % MARKER_CYCLE.length];
    nodes.forEach((node, index) => {
      const value = style === "number" ? String(index + 1) : listLetter(index + 1);
      const nextPath = [...path, value];
      const label =
        nextPath.length <= 2
          ? nextPath.join(".")
          : `${nextPath[0]}.${nextPath[1]}${nextPath.slice(2).join("")}`;
      labels.set(node.id, label);
      walk(node.children || [], nextPath, depth + 1);
    });
  };
  walk(blocks, [], 0);
  return labels;
}
