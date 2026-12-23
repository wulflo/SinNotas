/**
 * Plantilla del diario basada en una **nota normal** de la bóveda (bullets
 * editables como cualquier nota), no en un textarea. Es independiente de las
 * plantillas de `templates/`: se reconoce por la propiedad
 * `daily-template: true` y se copia automáticamente en cada diario nuevo,
 * junto con los hábitos activos como propiedades vacías.
 */
import type { BlockNode, PageData } from "../types";
import { cloneTree, generateId } from "./tree-engine";
import { frontmatterValue, type HabitDefinition } from "./habits";

export const DAILY_TEMPLATE_FLAG_PROPERTY = "daily-template";
/** Título por defecto de la nota-plantilla si hay que crearla. */
export const DAILY_TEMPLATE_TITLE = "Plantilla diaria";

/** `{{date}}` / `{{title}}` se sustituyen al aplicar la plantilla. */
export function expandTemplateText(
  text: string,
  page: Pick<PageData, "journalDate" | "title">
): string {
  return text
    .replace(/\{\{date\}\}/g, page.journalDate ?? "")
    .replace(/\{\{title\}\}/g, page.title);
}

/** ¿Es la nota-plantilla del diario? */
export function isDailyTemplatePage(page: PageData): boolean {
  const raw = frontmatterValue(page.frontmatter, DAILY_TEMPLATE_FLAG_PROPERTY);
  return raw !== undefined && /^(?:true|yes|1|s[ií])$/i.test(raw.trim());
}

export function findDailyTemplatePage(pages: readonly PageData[]): PageData | null {
  return pages.find(isDailyTemplatePage) ?? null;
}

function yamlKey(line: string): string {
  return (line.match(/^\s*([^:#][^:]*?)\s*::?/) ?? [])[1]?.trim().toLowerCase() ?? "";
}

/** Añade o reemplaza líneas YAML por clave, conservando el resto. */
export function mergeFrontmatterLines(
  existing: readonly string[],
  incoming: readonly string[]
): string[] {
  const lines = [...existing];
  for (const line of incoming) {
    const key = yamlKey(line);
    const index = key ? lines.findIndex((candidate) => yamlKey(candidate) === key) : -1;
    if (index >= 0) lines[index] = line;
    else lines.push(line);
  }
  return lines;
}

/** Propiedades vacías de los hábitos activos (`clave: ""`), sin inventar datos. */
export function habitFrontmatterLines(habits: readonly HabitDefinition[]): string[] {
  return habits.map((habit) => `${habit.key}: ""`);
}

/**
 * Aplica la nota-plantilla y los hábitos a un diario recién creado: fusiona el
 * frontmatter (sin copiar la marca de plantilla), clona los bullets con ids
 * nuevos y expande los placeholders. Sin plantilla deja los bloques iniciales.
 */
export function applyDailyTemplateToJournal(
  journal: PageData,
  template: PageData | null,
  habits: readonly HabitDefinition[]
): void {
  const templateFrontmatter = (template?.frontmatter ?? []).filter(
    (line) => yamlKey(line) !== DAILY_TEMPLATE_FLAG_PROPERTY
  );
  const frontmatter = [...templateFrontmatter, ...habitFrontmatterLines(habits)];
  if (frontmatter.length > 0) {
    journal.frontmatter = mergeFrontmatterLines(journal.frontmatter ?? [], frontmatter);
  }

  if (template && template.blocks.length > 0) {
    const cloned = cloneTree([...template.blocks]);
    const regenerate = (nodes: BlockNode[]): void => {
      for (const node of nodes) {
        node.id = generateId();
        if (node.content) node.content = expandTemplateText(node.content, journal);
        regenerate(node.children ?? []);
      }
    };
    regenerate(cloned);
    journal.blocks = cloned;
  }
}
