// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderAboutSection } from "./settings-about";

describe("Acerca de (Mobile)", () => {
  it("pinta el título y las filas de versión, creador y licencia", () => {
    const panel = document.createElement("div");
    renderAboutSection(panel);
    expect(panel.querySelector(".mobile-about-title")?.textContent).toContain("SinNotas");
    const rows = [...panel.querySelectorAll(".mobile-about-row")].map((row) => row.textContent || "");
    expect(rows).toHaveLength(3);
    expect(rows.join(" ")).toContain("MIT");
    expect(rows.join(" ")).toContain("Wulflo");
    expect(rows.join(" ")).toMatch(/\d+\.\d+\.\d+/);
  });
});
