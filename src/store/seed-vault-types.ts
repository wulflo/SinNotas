/** Cadenas visibles de la bóveda semilla por idioma, indexadas por ids estables. */
export interface SeedLanguageOverrides {
  /** Título de página original → título traducido. */
  titles: Record<string, string>;
  /** id de bloque → contenido traducido (solo texto visible). */
  blocks: Record<string, string>;
  /** id de revisión → resumen traducido. */
  summaries: Record<string, string>;
}
