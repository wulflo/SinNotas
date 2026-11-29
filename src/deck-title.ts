/**
 * Separador canónico entre mazos en el título de una nota.
 *
 * El título de una nota es también su nombre de archivo, así que el separador
 * debe ser válido en Windows, macOS y Linux. Los dos puntos (`::`) no lo son
 * en Windows; la flecha `→` sí lo es y representa claramente la jerarquía.
 */
export const DECK_SEPARATOR = " → ";

/**
 * Alias aceptados al escribir o al leer títulos antiguos:
 * - `::` y `›`/`»` para conservar títulos creados con la convención anterior.
 * - `->`, `=>` y `>` como formas fáciles de escribir una flecha.
 */
const DECK_SEPARATOR_PATTERN = /\s*(?:->|=>|::|›|»|→|>)\s*/;

/**
 * Los títulos se normalizan muchas veces por render (árbol de mazos, filtro,
 * switcher). Las funciones son puras, así que se memoizan con una cota para no
 * repetir regex y `toLocaleLowerCase` sobre miles de notas.
 */
const SPLIT_CACHE_LIMIT = 8192;
const splitCache = new Map<string, string[]>();
const normalizedCache = new Map<string, string>();
const keyCache = new Map<string, string>();

function remember<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= SPLIT_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  return value;
}

/** Divide un título en sus segmentos de mazo, descartando vacíos. */
export function splitDeckTitle(title: string): string[] {
  const cached = splitCache.get(title);
  if (cached) return cached;
  const trimmed = title.trim();
  const segments = trimmed
    ? trimmed
        .split(DECK_SEPARATOR_PATTERN)
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    : [];
  return remember(splitCache, title, segments).slice();
}

/**
 * Convierte cualquier alias de separador al canónico `→`.
 *
 * Si el título no tiene separadores se conserva tal cual (salvo espacios en
 * los extremos). Así los títulos normales no cambian al renombrarlos.
 */
export function normalizeDeckTitle(title: string): string {
  const cached = normalizedCache.get(title);
  if (cached !== undefined) return cached;
  const normalized = splitDeckTitle(title).join(DECK_SEPARATOR);
  return remember(normalizedCache, title, normalized);
}

/** Clave canonicalizada para comparar títulos de mazo sin repetir locale/lower. */
export function deckTitleKey(title: string): string {
  const cached = keyCache.get(title);
  if (cached !== undefined) return cached;
  const key = normalizeDeckTitle(title).toLocaleLowerCase("es");
  return remember(keyCache, title, key);
}

/**
 * Devuelve un título seguro para usarlo como nombre de archivo.
 *
 * A diferencia de `normalizeDeckTitle`, sustituye los caracteres prohibidos
 * por `-` en lugar de rechazar el título. Se usa al crear notas desde la
 * búsqueda o desde un wikilink, donde no hay un formulario que pueda mostrar
 * un error antes de escribir el archivo.
 */
export function sanitizeDeckTitle(title: string): string {
  return splitDeckTitle(title)
    .map((segment) => segment.replace(/[\\/:*?"<>|]/g, "-").trim())
    .filter((segment) => segment.length > 0)
    .join(DECK_SEPARATOR);
}

/** Comprueba si algún segmento conserva caracteres no válidos para un archivo. */
export function hasInvalidDeckTitleCharacters(segments: readonly string[]): boolean {
  return segments.some((segment) => /[\\/:*?"<>|]/.test(segment));
}
