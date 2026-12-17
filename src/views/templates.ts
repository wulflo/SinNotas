/**
 * Plantillas de la bóveda: notas normales guardadas bajo `templates/` (fuera
 * de `.sinnotas`, así que viajan con la bóveda y se editan con el editor
 * completo). La colección opcional vive en el frontmatter de la propia nota.
 *
 * La inserción clona el árbol de la plantilla y regenera los ids de bloque
 * para que la jerarquía se conserve sin chocar con los ids de la nota destino.
 */
import type { BlockNode, PageData } from "../types";
import { cloneTree, findNodeLocation, generateId } from "../editor/tree-engine";
import { translate } from "../i18n";
import { pagePropertyValue, updateAllPagesYamlProperty } from "./all-pages-properties";

export const TEMPLATES_DIR = "templates";
/** Propiedad YAML con la colección de la plantilla. */
export const TEMPLATE_COLLECTION_PROPERTY = "template-collection";

function normalizedPath(page: PageData): string {
  return (page.path || "").replace(/\\/g, "/").replace(/^\/+/, "");
}

/** Una nota es plantilla si vive bajo `templates/`. */
export function isTemplatePage(page: PageData): boolean {
  return normalizedPath(page).startsWith(`${TEMPLATES_DIR}/`);
}

/** Colección declarada en el frontmatter, si existe. */
export function templateCollection(page: PageData): string | undefined {
  const value = pagePropertyValue(page, TEMPLATE_COLLECTION_PROPERTY)?.trim();
  return value || undefined;
}

/**
 * Frontmatter sin la colección de plantilla. `updateAllPagesYamlProperty()`
 * serializa un YAML vacío como `{}`; aquí se descarta para no dejar basura.
 */
export function removeTemplateCollection(
  frontmatter: readonly string[] | undefined
): string[] {
  const next = updateAllPagesYamlProperty(frontmatter, TEMPLATE_COLLECTION_PROPERTY, "");
  return next.length === 1 && next[0].trim() === "{}" ? [] : next;
}

/** Aplica (o quita, con valor vacío) la colección en el frontmatter de la nota. */
export function setTemplateCollection(page: PageData, value: string): void {
  const trimmed = value.trim();
  // Un `{}` residual (YAML vacío serializado) haría que js-yaml escriba un
  // mapa de flujo ilegible para el lector de propiedades: se descarta.
  const current = (page.frontmatter ?? []).filter((line) => line.trim() !== "{}");
  page.frontmatter = trimmed
    ? updateAllPagesYamlProperty(current, TEMPLATE_COLLECTION_PROPERTY, trimmed)
    : removeTemplateCollection(current);
}

/** Plantillas ordenadas alfabéticamente por título (números naturales). */
export function listTemplatePages(pages: readonly PageData[]): PageData[] {
  return pages
    .filter((page) => isTemplatePage(page))
    .sort((left, right) =>
      left.title.localeCompare(right.title, undefined, { sensitivity: "base", numeric: true })
    );
}

/** Segmentos de la colección: «Universidad/Matemáticas» → ["Universidad", "Matemáticas"]. */
export function templateCollectionPath(page: PageData): string[] {
  const collection = templateCollection(page);
  return collection
    ? collection
        .split("/")
        .map((segment) => segment.trim())
        .filter(Boolean)
    : [];
}

export interface TemplateCollectionNode {
  /** Ruta completa, p. ej. «Universidad/Matemáticas». */
  path: string;
  /** Último segmento. */
  name: string;
  /** 0 para colecciones raíz. */
  depth: number;
  /** Plantillas asignadas exactamente a esta colección. */
  templates: PageData[];
  /** Plantillas de esta colección y sus subcolecciones. */
  total: number;
}

/**
 * Árbol de colecciones aplanado en orden alfabético. Las colecciones
 * intermedias existen aunque solo haya plantillas en una subcolección
 * («A/B» crea también «A»). No hay colecciones vacías: una colección vive
 * mientras alguna plantilla la referencie.
 */
export function templateCollectionTree(
  pages: readonly PageData[]
): TemplateCollectionNode[] {
  const nodes = new Map<string, TemplateCollectionNode>();
  const ensure = (path: string): TemplateCollectionNode => {
    const existing = nodes.get(path);
    if (existing) return existing;
    const segments = path.split("/");
    const node: TemplateCollectionNode = {
      path,
      name: segments[segments.length - 1],
      depth: segments.length - 1,
      templates: [],
      total: 0,
    };
    nodes.set(path, node);
    if (segments.length > 1) ensure(segments.slice(0, -1).join("/"));
    return node;
  };
  for (const template of listTemplatePages(pages)) {
    const path = templateCollectionPath(template).join("/");
    if (path) ensure(path).templates.push(template);
  }
  for (const node of nodes.values()) {
    let current: string | undefined = node.path;
    while (current) {
      const target = nodes.get(current);
      if (target) target.total += node.templates.length;
      current = current.includes("/") ? current.slice(0, current.lastIndexOf("/")) : undefined;
    }
  }
  return [...nodes.values()].sort((left, right) =>
    left.path.localeCompare(right.path, undefined, { sensitivity: "base", numeric: true })
  );
}

/**
 * Valor de colección tras renombrar `from` → `to`. Renombrar una colección
 * renombra también sus subcolecciones («A/B» → «X/B»). `null` = no aplica.
 */
export function renameCollectionValue(
  value: string | undefined,
  from: string,
  to: string
): string | null {
  if (!value) return null;
  if (value === from) return to;
  if (value.startsWith(`${from}/`)) return `${to}${value.slice(from.length)}`;
  return null;
}

/**
 * Valor de colección tras borrar `from`: las plantillas exactas quedan sin
 * colección ("") y las subcolecciones se promueven («A/B» al borrar «A» queda
 * «B»). Las plantillas nunca se borran. `null` = no aplica.
 */
export function deleteCollectionValue(
  value: string | undefined,
  from: string
): string | null {
  if (!value) return null;
  if (value === from) return "";
  if (value.startsWith(`${from}/`)) return value.slice(from.length + 1);
  return null;
}

/** Texto del submenú `/` para las plantillas guardadas. */
export function templateCommandLabel(page: PageData): string {
  return `${translate("Plantilla")}: ${page.title}`;
}

export interface TemplateInsertion {
  /** Árbol resultante con la plantilla insertada. */
  blocks: BlockNode[];
  /** El bloque vacío que se reemplazó, o el destino bajo el que se insertó. */
  targetId: string;
  /** Último bloque insertado: destino del cursor. */
  cursorId: string;
}

/**
 * Inserta el árbol de una plantilla en la nota:
 * - si el bloque destino está vacío (sin texto ni hijos), lo reemplaza por la
 *   raíz de la plantilla, de modo que `/` en un bullet vacío reproduce la
 *   estructura exacta;
 * - si tiene contenido, inserta la plantilla como bullets hermanos justo
 *   debajo, sin tocar lo escrito.
 * Los hijos conservan su jerarquía y todos los ids se regeneran.
 */
export function insertTemplateTree(
  tree: BlockNode[],
  targetId: string,
  templateBlocks: readonly BlockNode[]
): TemplateInsertion | null {
  if (templateBlocks.length === 0) return null;
  const next = cloneTree(tree);
  const location = findNodeLocation(next, targetId);
  if (!location) return null;

  const cloned = cloneTree([...templateBlocks]);
  const insertedIds: string[] = [];
  const regenerate = (nodes: BlockNode[]): void => {
    for (const node of nodes) {
      node.id = generateId();
      insertedIds.push(node.id);
      regenerate(node.children || []);
    }
  };
  regenerate(cloned);

  const target = location.parentList[location.index];
  const isEmpty =
    target.type === "text" &&
    !target.content.trim() &&
    (target.children?.length ?? 0) === 0;
  if (isEmpty) {
    location.parentList.splice(location.index, 1, ...cloned);
  } else {
    location.parentList.splice(location.index + 1, 0, ...cloned);
  }
  return {
    blocks: next,
    targetId,
    cursorId: insertedIds[insertedIds.length - 1] ?? targetId,
  };
}
