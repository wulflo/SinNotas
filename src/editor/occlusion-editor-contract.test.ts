import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { missingOcclusionEditorFeatures } from "./occlusion-editor-contract";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path: string): string => readFileSync(`${root}${path}`, "utf8");

describe("paridad de editores de oclusión (desktop / review)", () => {
  it("ambas superficies implementan las mismas capacidades", () => {
    const missing = missingOcclusionEditorFeatures({
      desktopHtml: read("index.html"),
      desktopTs: read("src/desktop.ts"),
      desktopCss: read("src/style.css"),
      mobileTs:
        read("src/mobile/review-app.ts") +
        read("src/mobile/occlusion-editor.ts") +
        read("src/mobile/occlusion-controller.ts"),
      mobileCss: read("src/mobile/mobile.css"),
    });

    expect(missing).toEqual([]);
  });

  it("el marquee iniciado fuera de la imagen se repinta durante el arrastre", () => {
    const desktopTs = read("src/desktop.ts");
    expect(desktopTs).toMatch(
      /if \(imageOcclusionViewport\.hasPointerCapture\(event\.pointerId\)\) renderImageOcclusionEditor\(\);/
    );
  });

  it("el marquee es un rectángulo sólido y translúcido", () => {
    const desktopCss = read("src/style.css");
    expect(desktopCss).toMatch(/\.image-occlusion-marquee\s*\{[^}]*border:\s*2px solid var\(--ls-accent\)/m);
    expect(desktopCss).toMatch(
      /\.image-occlusion-marquee\s*\{[^}]*background:\s*color-mix\(in srgb, var\(--ls-accent\) 22%, transparent\)/m
    );
  });
});
