import { describe, expect, it } from "vitest";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { localizedSeedPages } from "./seed-vault-i18n";
import { initialVaultPages } from "./vault";
import { SEED_EN } from "./seed-vault-en";
import { SEED_ZH } from "./seed-vault-zh";
import { SEED_KO } from "./seed-vault-ko";
import { SEED_HI } from "./seed-vault-hi";

const titles = (pages: typeof initialVaultPages): Set<string> =>
  new Set(pages.map((page) => page.title));

const wikilinkTargets = (pages: typeof initialVaultPages): string[] =>
  pages.flatMap((page) =>
    getAllBlocksFlat(page.blocks).flatMap((block) =>
      [...block.content.matchAll(/\[\[([^\]|#]+)/g)].map((match) => match[1].trim())
    )
  );

describe("semilla localizada", () => {
  it("es devuelve una copia de la semilla canónica sin mutarla", () => {
    const pages = localizedSeedPages("es");
    expect(pages).toEqual(initialVaultPages);
    expect(pages).not.toBe(initialVaultPages);
    expect(pages[0].blocks[0]).not.toBe(initialVaultPages[0].blocks[0]);
  });

  it("en traduce títulos y textos y conserva la estructura de bloques", () => {
    const pages = localizedSeedPages("en");
    expect(pages.map((page) => page.title)).toEqual(
      initialVaultPages.map((page) =>
        page.title === "Diarios"
          ? "Journals"
          : page.title === "Tarjetas de repaso"
            ? "Review cards"
            : page.title
      )
    );
    const flatIds = (list: typeof initialVaultPages): string[] =>
      list.flatMap((page) => getAllBlocksFlat(page.blocks).map((block) => block.id));
    expect(flatIds(pages)).toEqual(flatIds(initialVaultPages));

    // Los wikilinks traducidos siguen apuntando a notas existentes.
    const available = titles(pages);
    for (const target of wikilinkTargets(pages)) expect(available.has(target)).toBe(true);

    const welcome = pages.find((page) => page.id === "p-welcome");
    expect(welcome).toBeTruthy();
    if (welcome) {
      const contents = getAllBlocksFlat(welcome.blocks).map((block) => block.content);
      expect(contents.some((content) => content.includes("Bienvenido"))).toBe(false);
      expect(contents.some((content) => content.includes("Welcome to"))).toBe(true);
    }
  });

  const SEEDS = { en: SEED_EN, zh: SEED_ZH, ko: SEED_KO, hi: SEED_HI };
  const keysOf = (seed: typeof SEED_EN): Record<string, string[]> => ({
    titles: Object.keys(seed.titles).sort(),
    blocks: Object.keys(seed.blocks).sort(),
    summaries: Object.keys(seed.summaries).sort(),
  });

  it("todos los idiomas cubren las mismas claves y sin valores vacíos", () => {
    const expected = keysOf(SEED_EN);
    for (const [language, seed] of Object.entries(SEEDS)) {
      expect(keysOf(seed), language).toEqual(expected);
      for (const value of [
        ...Object.values(seed.titles),
        ...Object.values(seed.blocks),
        ...Object.values(seed.summaries),
      ]) {
        expect(value.trim().length, language).toBeGreaterThan(0);
      }
    }
  });

  it.each(["es", "en", "zh", "ko", "hi"] as const)(
    "%s mantiene los wikilinks resolubles",
    (language) => {
      const pages = localizedSeedPages(language);
      const available = titles(pages);
      for (const target of wikilinkTargets(pages)) {
        expect(available.has(target), target).toBe(true);
      }
    }
  );
});
