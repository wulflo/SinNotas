import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  fileURLToPath(new URL("../../src/style.css", import.meta.url)),
  "utf8"
);

describe("all-pages property cell layout", () => {
  it("allows value suggestions to extend outside the table cell", () => {
    const rule = css.match(/\.all-pages-table \.all-pages-property-cell\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/overflow:\s*visible/);
  });

  it("positions suggestions above the cell when the table scroll area is too short", () => {
    const rule = css.match(
      /\.all-pages-property-value-suggestions\.opens-upward\s*\{([^}]*)\}/
    )?.[1] ?? "";
    expect(rule).toMatch(/bottom:\s*calc\(100%\s*-/);
  });
});
