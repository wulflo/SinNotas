/**
 * Títulos de las notas de referencia: normalización y persistencia por
 * dispositivo. Extraído de `desktop.ts` para probarlo sin DOM.
 */

/** Ranuras máximas del panel de referencias. */
export const MAX_REFERENCE_NOTES = 2;

export interface ReferenceTitlesStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Recorta, descarta vacíos y duplicados y acota al máximo de ranuras. */
export function normalizeReferenceTitles(
  values: readonly unknown[],
  max = MAX_REFERENCE_NOTES
): string[] {
  const seen = new Set<string>();
  const titles: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const title = value.trim();
    if (!title || seen.has(title) || titles.length >= max) continue;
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
