/**
 * Índice derivado de las claves YAML de «Todas las páginas».
 *
 * El diálogo de filtros necesita saber qué propiedades existen sin recorrer y
 * parsear el frontmatter de todas las notas cada vez que se abre. Este índice
 * sigue el mismo patrón que `ContentSearchIndex`: `getStructural` fuerza una
 * reconstrucción cuando cambia el conjunto de notas y `getPageVersion` permite
 * reindexar solo las notas modificadas. Las notas con bloques diferidos
 * (`blocksLoaded === false`) no se hidratan: el frontmatter ya viene en la
 * carga de metadatos.
 */
import type { PageData } from "../types";
import type { VaultVersionView } from "../store/vault";
import { propertyKeysOfPage } from "./all-pages-properties";

export class AllPagesPropertyIndex {
  private structural = Number.NaN;
  private versions = new Map<string, number>();
  private keysByPage = new Map<string, Set<string>>();
  private keys: string[] = [];

  /** Devuelve las claves ordenadas, recalculando solo lo que ha cambiado. */
  public update(pages: readonly PageData[], versionView?: VaultVersionView): string[] {
    const structural = versionView?.getStructural() ?? 0;
    if (structural !== this.structural) {
      this.structural = structural;
      this.versions.clear();
      this.keysByPage.clear();
    }

    let changed = false;
    const ids = new Set<string>();
    pages.forEach((page) => {
      ids.add(page.id);
      const version = versionView?.getPageVersion(page) ?? 0;
      if (this.keysByPage.has(page.id) && this.versions.get(page.id) === version) return;
      this.versions.set(page.id, version);
      this.keysByPage.set(page.id, new Set(propertyKeysOfPage(page)));
      changed = true;
    });
    this.keysByPage.forEach((_value, id) => {
      if (ids.has(id)) return;
      this.keysByPage.delete(id);
      this.versions.delete(id);
      changed = true;
    });

    if (changed) {
      const all = new Set<string>();
      this.keysByPage.forEach((pageKeys) => pageKeys.forEach((key) => all.add(key)));
      this.keys = [...all].sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
      );
    }
    return this.keys;
  }

  /** Fuerza una reconstrucción completa (cambio de bóveda o de host). */
  public reset(): void {
    this.structural = Number.NaN;
    this.versions.clear();
    this.keysByPage.clear();
    this.keys = [];
  }
}

/** Tamaño de cada tanda del buscador de propiedades del diálogo de filtros. */
export const ALL_PAGES_PROPERTY_RESULTS_CHUNK = 20;
