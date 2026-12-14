import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseImageOcclusions } from "../editor/image-occlusion";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { initialVaultPages } from "./vault";

const contents = (): string[] =>
  initialVaultPages.flatMap((page) =>
    getAllBlocksFlat(page.blocks).map((block) => block.content)
  );

describe("notas Markdown que se instalan por defecto", () => {
  it("usa resaltado para los huecos cloze, sin sintaxis de llaves", () => {
    const blocks = contents();
    expect(blocks.some((content) => content.includes("{{"))).toBe(false);
    const clozeCards = blocks.filter(
      (content) => content.includes("#card") && /==[^=\n]+==/.test(content)
    );
    expect(clozeCards.length).toBeGreaterThan(0);
  });

  it("no conserva lenguaje de fases iniciales de desarrollo", () => {
    const all = contents().join("\n");
    expect(all).not.toContain("borrador inicial");
    expect(all).not.toContain("Datomic");
    expect(all).not.toContain("Versión inicial");
    expect(all).not.toContain("Integrar el algoritmo");
  });

  it("la nota de bienvenida enumera las nueve vistas", () => {
    const all = contents().join("\n");
    expect(all).toContain(
      "Nueve vistas: Editor, Diarios, Flashcards, Grafo, Kanban, Todas las notas, Bibliografía, PDF y Panel de productividad."
    );
    expect(all).not.toContain("Ocho vistas");
  });

  it("mantiene las cuatro notas, sus wikilinks y las tarjetas básicas", () => {
    const titles = new Set(initialVaultPages.map((page) => page.title));
    expect(titles.size).toBe(4);
    const links = contents().flatMap((content) =>
      [...content.matchAll(/\[\[([^\]|]+)/g)].map((match) => match[1].trim())
    );
    expect(links.length).toBeGreaterThan(0);
    links.forEach((target) => expect(titles.has(target)).toBe(true));
    // La tarjeta básica es un bullet #card cuyo anverso es el texto y cuyo
    // reverso son los hijos (el tipo inline con `::` ya no existe).
    const basicCards = initialVaultPages.flatMap((page) =>
      getAllBlocksFlat(page.blocks).filter(
        (block) => block.content.includes("#card") && block.children.length > 0
      )
    );
    expect(basicCards.length).toBeGreaterThan(0);
    expect(contents().some((content) => content.includes(" :: "))).toBe(false);
  });

  it("instala una tarjeta de oclusión y el PNG al que apunta", () => {
    const imageBlocks = initialVaultPages.flatMap((page) =>
      getAllBlocksFlat(page.blocks).filter((block) => block.type === "image")
    );
    const occlusion = imageBlocks.find(
      (block) =>
        block.content.includes("image-occlusions::") &&
        block.content.includes("![Mapa de repaso](assets/seed-occlusion.png)")
    );
    expect(occlusion).toBeDefined();
    expect(occlusion?.imageAlt).toBe("Mapa de repaso");

    const regions = parseImageOcclusions(occlusion!.content);
    expect(regions.length).toBeGreaterThan(0);
    regions.forEach((region) => {
      expect(region.source).toBe("assets/seed-occlusion.png");
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.y).toBeGreaterThanOrEqual(0);
      expect(region.width).toBeGreaterThan(0);
      expect(region.height).toBeGreaterThan(0);
      expect(region.x + region.width).toBeLessThanOrEqual(1);
      expect(region.y + region.height).toBeLessThanOrEqual(1);
    });

    const png = readFileSync(
      fileURLToPath(new URL("../assets/seed-occlusion.png", import.meta.url))
    );
    expect(png.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    );
    expect(png.byteLength).toBeLessThan(100 * 1024);
  });
});
