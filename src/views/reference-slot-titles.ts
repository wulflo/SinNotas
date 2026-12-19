/**
 * Títulos de las notas de referencia: normalización y persistencia por
 * dispositivo. Extraído de `desktop.ts` para probarlo sin DOM.
 */

/** Pestañas máximas del panel de referencias (10 R + el grafo). */
export const MAX_REFERENCE_NOTES = 10;

export interface ReferenceTitlesStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Recorta, deduplica (la repetida queda como ranura vacía), conserva las
 * ranuras vacías intermedias y acota al máximo. La posición es la pestaña:
 * descartar los vacíos desordenaría R1…Rn.
 */
export function normalizeReferenceTitles(
  values: readonly unknown[],
  max = MAX_REFERENCE_NOTES
): string[] {
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const value of values) {
    if (titles.length >= max) break;
    const title = typeof value === "string" ? value.trim() : "";
    if (!title) {
      titles.push("");
      continue;
    }
    if (seen.has(title)) {
      titles.push("");
      continue;
    }
    seen.add(title);
    titles.push(title);
  }
  return titles;
}

/**
 * Lee la lista guardada; si no hay nada válido, migra la clave antigua de una
 * sola nota. Un almacenamiento corrupto no impide abrir el panel.
 */
export function readReferenceTitles(
  storage: ReferenceTitlesStorage,
  listKey: string,
  legacyKey: string,
  max = MAX_REFERENCE_NOTES
): string[] {
  try {
    const raw = storage.getItem(listKey);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const titles = normalizeReferenceTitles(parsed, max);
        return titles.length > 0 ? titles : [""];
      }
    }
    const legacy = storage.getItem(legacyKey)?.trim();
    if (legacy) return [legacy];
  } catch {
    // Un localStorage corrupto no debe impedir abrir el panel.
  }
  return [""];
}

/** Guarda la lista normalizada y elimina la clave antigua. */
export function persistReferenceTitles(
  storage: ReferenceTitlesStorage,
  listKey: string,
  legacyKey: string,
  titles: readonly string[],
  max = MAX_REFERENCE_NOTES
): void {
  try {
    storage.setItem(listKey, JSON.stringify(normalizeReferenceTitles(titles, max)));
    storage.removeItem(legacyKey);
  } catch {
    // La selección sigue funcionando durante la sesión.
  }
}

/** Pestaña activa del panel: el grafo o una ranura de referencia. */
export type ReferenceActiveTab = "graph" | number;

/** Interpreta el valor guardado; fuera de rango cae a la primera pestaña. */
export function parseReferenceActiveTab(
  raw: string | null,
  tabCount: number
): ReferenceActiveTab {
  if (raw === "graph") return "graph";
  const index = raw === null ? Number.NaN : Number(raw);
  if (Number.isInteger(index) && index >= 0 && index < tabCount) return index;
  return tabCount > 0 ? 0 : "graph";
}

export function serializeReferenceActiveTab(tab: ReferenceActiveTab): string {
  return tab === "graph" ? "graph" : String(tab);
}
