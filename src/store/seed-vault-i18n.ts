/**
 * Traducción de la bóveda semilla.
 *
 * La semilla canónica vive en español (`initialVaultPages`). Aquí se declaran
 * las cadenas visibles por idioma, indexadas por ids estables (página, bloque o
 * revisión), para no duplicar la estructura ni tocar propiedades técnicas.
 */
import type { InterfaceLanguage } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { initialVaultPages } from "./vault";
import { SEED_EN } from "./seed-vault-en";
import { SEED_ZH } from "./seed-vault-zh";
import { SEED_KO } from "./seed-vault-ko";
import { SEED_HI } from "./seed-vault-hi";
import type { SeedLanguageOverrides } from "./seed-vault-types";

const OVERRIDES: Partial<Record<InterfaceLanguage, SeedLanguageOverrides>> = {
  en: SEED_EN,
  zh: SEED_ZH,
  ko: SEED_KO,
  hi: SEED_HI,
};

/** Inglés como puente si algún idioma aún no tiene semilla revisada. */
function overridesFor(language: InterfaceLanguage): SeedLanguageOverrides | null {
  return OVERRIDES[language] ?? (language === "es" ? null : SEED_EN);
}

function localizeBlocks(blocks: BlockNode[], overrides: SeedLanguageOverrides): void {
  for (const block of blocks) {
    const translated = overrides.blocks[block.id];
    if (translated !== undefined) block.content = translated;
    localizeBlocks(block.children, overrides);
  }
}

/** Copia de la semilla en el idioma pedido (la canónica no se muta). */
export function localizedSeedPages(language: InterfaceLanguage): PageData[] {
  const overrides = overridesFor(language);
  const pages = structuredClone(initialVaultPages);
  if (!overrides) return pages;
  for (const page of pages) {
    const title = overrides.titles[page.title];
    if (title) {
      page.path = page.path.replace(page.title, title);
      page.title = title;
    }
    for (const revision of page.revisions ?? []) {
      const summary = overrides.summaries[revision.id];
      if (summary) revision.summary = summary;
      localizeBlocks(revision.blocks, overrides);
    }
    localizeBlocks(page.blocks, overrides);
  }
  return pages;
}
