/**
 * Callouts nativos de SinNotas.
 *
 * Un callout es una decoración de bloque guardada en el propio Markdown:
 *
 *   ```
 *   Texto del callout
 *   callout:: idea
 *   callout-title:: Idea
 *   callout-icon:: spark
 *   callout-color:: #f59e0b
 *   ```
 *
 * El bloque y sus hijos se pintan como una caja con icono, título y color.
 * La definición viaja en la nota (título/icono/color), así que una bóveda
 * sincronizada se ve igual en otro dispositivo sin depender de este registro.
 * El registro (integrados + personalizados en localStorage) solo alimenta el
 * selector y permite crear tipos nuevos con icono vectorial, nombre y color.
 */
import type { BlockNode } from "../types";

export interface CalloutIcon {
  id: string;
  /** Trazos `d` de un SVG 24×24 (solo contorno). */
  paths: readonly string[];
}

/** Iconos vectoriales propios, dibujados en una caja 24×24. */
export const CALLOUT_ICONS: readonly CalloutIcon[] = [
  { id: "info", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M12 11v5", "M12 8h.01"] },
  { id: "tip", paths: ["M9 18h6", "M10 22h4", "M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.3h6c0-1 .4-1.8 1-2.3A7 7 0 0 0 12 2"] },
  { id: "warning", paths: ["M12 3 2 21h20L12 3", "M12 9v5", "M12 18h.01"] },
  { id: "danger", paths: ["M12 2 2 12l10 10 10-10L12 2", "M12 7v6", "M12 16h.01"] },
  { id: "success", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "m8 12 3 3 5-6"] },
  { id: "note", paths: ["M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-5", "M14 3v5h5", "M8 13h6", "M8 17h4"] },
  { id: "quote", paths: ["M4 6h6v6H4V6", "M14 6h6v6h-6V6", "M4 14c0 3 2 4 5 4", "M14 14c0 3 2 4 5 4"] },
  { id: "question", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M9.5 9a2.5 2.5 0 1 1 4 2c-.9.6-1.5 1.2-1.5 2.5", "M12 17h.01"] },
  { id: "flask", paths: ["M9 3h6", "M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3", "M7.5 15h9"] },
  { id: "bug", paths: ["M8 9a4 4 0 0 1 8 0v5a4 4 0 0 1-8 0V9", "M9 3l2 3", "M15 3l-2 3", "M4 11h4", "M16 11h4", "M4 16h4", "M16 16h4", "M12 18v3"] },
  { id: "todo", paths: ["M4 4h16v16H4V4", "m8 12 3 3 5-6"] },
  { id: "failure", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "m9 9 6 6", "m15 9-6 6"] },
  { id: "important", paths: ["M12 2v20", "M4 6h16", "M4 18h16"] },
  { id: "spark", paths: ["m12 3 2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z"] },
  { id: "star", paths: ["m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"] },
  { id: "fire", paths: ["M12 22c4 0 7-2.7 7-6.5 0-3-1.8-5.2-3.6-7.1C13.9 6.8 12.8 4.8 13 2c-3.2 2.1-5 5-4.2 8.2C7 9.4 6 11.2 6 13c0 4.8 2.6 9 6 9z"] },
  { id: "flag", paths: ["M5 3v18", "M5 4h12l-2 4 2 4H5"] },
  { id: "link", paths: ["M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1", "M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"] },
  { id: "clock", paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18", "M12 7v5l3 2"] },
  { id: "shield", paths: ["M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5z", "m8.5 12 2.5 2.5 4.5-5"] },
];

export interface CalloutDefinition {
  id: string;
  name: string;
  /** Id de `CALLOUT_ICONS`. */
  icon: string;
  /** Color hex `#rrggbb`. */
  color: string;
  builtin?: boolean;
}

export const CALLOUT_COLORS: readonly string[] = [
  "#3b82f6",
  "#22c55e",
  "#eab308",
  "#f59e0b",
  "#ef4444",
  "#a855f7",
  "#14b8a6",
  "#ec4899",
  "#64748b",
];

export const CALLOUT_STORAGE_KEY = "sinnotas-callouts-v1";
const DEFAULT_COLOR = "#3b82f6";
const DEFAULT_ICON = "note";

export const BUILTIN_CALLOUTS: readonly CalloutDefinition[] = [
  { id: "note", name: "Nota", icon: "note", color: "#3b82f6", builtin: true },
  { id: "tip", name: "Consejo", icon: "tip", color: "#22c55e", builtin: true },
  { id: "warning", name: "Aviso", icon: "warning", color: "#eab308", builtin: true },
  { id: "caution", name: "Precaución", icon: "danger", color: "#f59e0b", builtin: true },
  { id: "important", name: "Importante", icon: "important", color: "#ef4444", builtin: true },
  { id: "question", name: "Pregunta", icon: "question", color: "#a855f7", builtin: true },
  { id: "example", name: "Ejemplo", icon: "flask", color: "#14b8a6", builtin: true },
  { id: "quote", name: "Cita", icon: "quote", color: "#64748b", builtin: true },
  { id: "success", name: "Éxito", icon: "success", color: "#22c55e", builtin: true },
  { id: "failure", name: "Fallo", icon: "failure", color: "#ef4444", builtin: true },
  { id: "idea", name: "Idea", icon: "spark", color: "#eab308", builtin: true },
  { id: "todo", name: "Pendiente", icon: "todo", color: "#3b82f6", builtin: true },
];

export const CALLOUT_PROPERTY_PATTERN = /^callout(?:-title|-icon|-color)?::/i;

function isHexColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

function sanitizeDefinition(value: unknown): CalloutDefinition | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const icon = typeof raw.icon === "string" ? raw.icon.trim() : "";
  if (!id || !name || !icon) return null;
  return {
    id: id.slice(0, 60),
    name: name.slice(0, 60),
    icon: CALLOUT_ICONS.some((candidate) => candidate.id === icon) ? icon : DEFAULT_ICON,
    color: isHexColor(raw.color) ? raw.color : DEFAULT_COLOR,
  };
}

/** Callouts creados por el usuario (localStorage; puede no haber almacenamiento). */
export function readCustomCallouts(): CalloutDefinition[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(CALLOUT_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    const seen = new Set(BUILTIN_CALLOUTS.map((callout) => callout.id));
    const out: CalloutDefinition[] = [];
    for (const entry of parsed) {
      const callout = sanitizeDefinition(entry);
      if (!callout || seen.has(callout.id)) continue;
      seen.add(callout.id);
      out.push(callout);
    }
    return out;
  } catch {
    return [];
  }
}

export function writeCustomCallouts(callouts: readonly CalloutDefinition[]): void {
  try {
    localStorage.setItem(CALLOUT_STORAGE_KEY, JSON.stringify(callouts));
  } catch {
    // Sin almacenamiento: los personalizados duran la sesión.
  }
}

/** Borra un callout creado por el usuario (los integrados no se tocan). */
export function deleteCustomCallout(id: string): boolean {
  if (BUILTIN_CALLOUTS.some((callout) => callout.id === id)) return false;
  const current = readCustomCallouts();
  const next = current.filter((callout) => callout.id !== id);
  if (next.length === current.length) return false;
  writeCustomCallouts(next);
  return true;
}

export function allCallouts(): CalloutDefinition[] {
  return [...BUILTIN_CALLOUTS, ...readCustomCallouts()];
}

export function findCallout(id: string): CalloutDefinition | undefined {
  const normalized = id.trim().toLowerCase();
  return allCallouts().find((callout) => callout.id === normalized);
}

export function calloutIconPaths(iconId: string): readonly string[] {
  return CALLOUT_ICONS.find((icon) => icon.id === iconId)?.paths
    ?? CALLOUT_ICONS.find((icon) => icon.id === DEFAULT_ICON)!.paths;
}

/** SVG 24×24 de contorno con los trazos del icono pedido. */
export function createCalloutIcon(iconId: string, size = 18): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const path of calloutIconPaths(iconId)) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "path");
    node.setAttribute("d", path);
    svg.appendChild(node);
  }
  return svg;
}

/** Id estable a partir del nombre; sufija -2, -3… si ya existe. */
export function calloutIdFromName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "callout";
  const taken = new Set(allCallouts().map((callout) => callout.id));
  let id = base;
  let counter = 2;
  while (taken.has(id)) id = `${base}-${counter++}`;
  return id;
}

/** Valida y persiste un callout nuevo. Devuelve null si el nombre no sirve. */
export function createCallout(input: {
  name: string;
  icon: string;
  color: string;
}): CalloutDefinition | null {
  const name = input.name.trim();
  if (!name || /[\r\n]/.test(name)) return null;
  const definition: CalloutDefinition = {
    id: calloutIdFromName(name),
    name: name.slice(0, 60),
    icon: CALLOUT_ICONS.some((icon) => icon.id === input.icon) ? input.icon : DEFAULT_ICON,
    color: isHexColor(input.color) ? input.color : DEFAULT_COLOR,
  };
  writeCustomCallouts([...readCustomCallouts(), definition]);
  return definition;
}

export interface ParsedCallout {
  id: string;
  title: string;
  icon: string;
  color: string;
}

function propertyValue(properties: readonly string[], key: string): string | undefined {
  const pattern = new RegExp(`^${key}::\\s*(.*)$`, "i");
  for (const property of properties) {
    const match = property.trim().match(pattern);
    if (match) return match[1].trim();
  }
  return undefined;
}

/**
 * Lee las propiedades `callout*::` de un bloque. Sin `callout::` no hay
 * callout. Título/icono/color caen al registro si faltan en la nota.
 */
export function parseCalloutProperties(properties: readonly string[]): ParsedCallout | null {
  const id = propertyValue(properties, "callout");
  if (!id) return null;
  const definition = findCallout(id);
  const icon = propertyValue(properties, "callout-icon");
  const color = propertyValue(properties, "callout-color");
  return {
    id,
    title: propertyValue(properties, "callout-title") || definition?.name || id,
    icon: icon && CALLOUT_ICONS.some((candidate) => candidate.id === icon)
      ? icon
      : definition?.icon || DEFAULT_ICON,
    color: isHexColor(color) ? color : definition?.color || DEFAULT_COLOR,
  };
}

/** Líneas `callout*::` que debe llevar un bloque para pintar el callout. */
export function calloutPropertyLines(callout: ParsedCallout): string[] {
  return [
    `callout:: ${callout.id}`,
    `callout-title:: ${callout.title}`,
    `callout-icon:: ${callout.icon}`,
    `callout-color:: ${callout.color}`,
  ];
}

/** Aplica (o reemplaza) el callout en el contenido del bloque. */
export function setCalloutOnBlock(
  node: BlockNode,
  callout: ParsedCallout | null
): void {
  const lines = node.content
    .split(/\r?\n/)
    .filter((line) => !CALLOUT_PROPERTY_PATTERN.test(line.trim()));
  if (callout) lines.push(...calloutPropertyLines(callout));
  node.content = lines.join("\n").replace(/\n+$/, "");
}
