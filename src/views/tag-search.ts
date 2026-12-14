/**
 * Índice de etiquetas del omnibar para web y bóvedas SAF (en las bóvedas
 * locales de Tauri lo sirve Rust con la caché de metadatos).
 *
 * Es incremental como `ContentSearchIndex`: se reconstruye al cambiar la
 * estructura de la bóveda y solo reindexa las notas cuyo epoch cambió. Así
 * escribir en el buscador no recorre la bóveda entera en cada tecla.
 */
import { fold } from "../store/content-search";
import type { VaultVersionView } from "../store/vault";
import type { PageData } from "../types";
import { pageTags } from "./page-links";

/** Etiqueta con el número de notas que la usan. */
export interface TagMatch {
  tag: string;
  count: number;
}

/** Tope de filas de etiquetas: el desplegable no debe crecer sin control. */
export const TAG_RESULTS_LIMIT = 8;

export class TagSearchIndex {
  private tagsByPage = new Map<string, string[]>();
  private view: VaultVersionView | null = null;
  private structural = -1;
  private epochs = new Map<string, number>();
  private hasIndex = false;

  /** Reconstruye (primera vez o bóveda nueva) o actualiza por epoch. */
  update(pages: readonly PageData[], versions: VaultVersionView): void {
    const structural = versions.getStructural();
    if (!this.hasIndex || this.view !== versions || this.structural !== structural) {
      this.structural = structural;
      this.view = versions;
      this.hasIndex = true;
      this.epochs = new Map();
      this.tagsByPage = new Map();
      pages.forEach((page) => {
        this.tagsByPage.set(page.path, pageTags(page));
        this.epochs.set(page.path, versions.getPageVersion(page));
      });
      return;
    }

    const currentPaths = new Set<string>();
    for (const page of pages) {
      currentPaths.add(page.path);
      if (this.epochs.get(page.path) !== versions.getPageVersion(page)) {
        this.tagsByPage.set(page.path, pageTags(page));
        this.epochs.set(page.path, versions.getPageVersion(page));
      }
    }
    // Notas borradas o renombradas: descartar sus etiquetas.
    for (const path of [...this.tagsByPage.keys()]) {
      if (!currentPaths.has(path)) {
        this.tagsByPage.delete(path);
        this.epochs.delete(path);
      }
    }
  }

  /**
   * Etiquetas que contienen la consulta (sin el `#` inicial), con el número de
   * notas. Orden: coincidencia exacta, prefijo, resto; luego frecuencia y
   * alfabético. Una nota cuenta una sola vez por etiqueta.
   */
  search(query: string, limit = TAG_RESULTS_LIMIT): TagMatch[] {
    const needle = fold(query.trim().replace(/^#+/, ""));
    if (!needle || limit <= 0) return [];

    // Clave plegada: «Rust» y «rust» son la misma etiqueta. Se conserva la
    // primera grafía encontrada y se suma una nota por cada una que la usa.
    const counts = new Map<string, TagMatch>();
    for (const tags of this.tagsByPage.values()) {
      const seen = new Set<string>();
      for (const tag of tags) {
        const key = fold(tag);
        if (seen.has(key)) continue;
        seen.add(key);
        if (!key.includes(needle)) continue;
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { tag, count: 1 });
      }
    }

    const rank = (key: string): number =>
      key === needle ? 0 : key.startsWith(needle) ? 1 : 2;
    return [...counts.entries()]
      .sort(
        ([leftKey, left], [rightKey, right]) =>
          rank(leftKey) - rank(rightKey) ||
          right.count - left.count ||
          left.tag.localeCompare(right.tag)
      )
      .map(([, entry]) => entry)
      .slice(0, limit);
  }
}
