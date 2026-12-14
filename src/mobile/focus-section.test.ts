// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { renderFocusSection, type FocusSectionHost } from "./focus-section";

function host(overrides: Partial<FocusSectionHost> = {}): FocusSectionHost {
  return {
    load: vi.fn(async () => undefined),
    isCurrent: () => true,
    getYear: () => 2026,
    setYear: vi.fn(),
    getReviewCounters: () => [],
    getFocusDays: () => [],
    rerender: vi.fn(),
    ...overrides,
  };
}

describe("sección Enfoque (Mobile)", () => {
  it("pinta año, métricas y gráficas con datos vacíos", async () => {
    const panel = document.createElement("div");
    const options = host();
    await renderFocusSection(panel, options);
    expect(options.load).toHaveBeenCalled();
    expect(panel.querySelector(".mobile-stats-header strong")?.textContent).toBe("2026");
    expect(panel.querySelectorAll(".mobile-stats-metric")).toHaveLength(6);
    expect(panel.querySelectorAll(".mobile-stats-chart")).toHaveLength(5);
  });

  it("las flechas cambian el año y repintan", async () => {
    const panel = document.createElement("div");
    const options = host();
    await renderFocusSection(panel, options);
    const [previous, next] = panel.querySelectorAll<HTMLButtonElement>(".mobile-stats-header button");
    next.click();
    expect(options.setYear).toHaveBeenCalledWith(2027);
    expect(options.rerender).toHaveBeenCalledWith(panel);
    previous.click();
    expect(options.setYear).toHaveBeenCalledWith(2025);
  });

  it("no pinta si la sección ya no está abierta", async () => {
    const panel = document.createElement("div");
    await renderFocusSection(panel, host({ isCurrent: () => false }));
    expect(panel.childElementCount).toBe(0);
  });
});
