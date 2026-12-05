// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SurfaceSplash } from "./surface-splash";

describe("SurfaceSplash", () => {
  let container: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
  });

  afterEach(() => {
    vi.useRealTimers();
    container.remove();
  });

  it("no aparece si la carga termina antes del retardo", () => {
    const splash = new SurfaceSplash(container, "flashcards", "Flashcards");
    const element = container.querySelector<HTMLElement>(".surface-splash");
    expect(element).not.toBeNull();

    splash.show();
    vi.advanceTimersByTime(100);
    splash.hide();
    vi.advanceTimersByTime(1000);

    expect(element?.hidden).toBe(true);
  });

  it("aparece tras el retardo y se mantiene un mínimo visible", () => {
    const splash = new SurfaceSplash(container, "settings", "Ajustes");
    const element = container.querySelector<HTMLElement>(".surface-splash");

    splash.show();
    vi.advanceTimersByTime(150);
    expect(element?.hidden).toBe(false);
    expect(element?.classList.contains("is-visible")).toBe(true);

    splash.hide();
    vi.advanceTimersByTime(500);
    expect(element?.hidden).toBe(true);
    expect(element?.classList.contains("is-visible")).toBe(false);
  });

  it("cada superficie usa su variante y su marca", () => {
    new SurfaceSplash(container, "settings", "Ajustes");
    new SurfaceSplash(container, "flashcards", "Flashcards");

    const settings = container.querySelector(".surface-splash--settings");
    const flashcards = container.querySelector(".surface-splash--flashcards");
    expect(settings?.querySelector("svg.surface-splash-mark")).not.toBeNull();
    expect(settings?.querySelectorAll("svg path").length).toBeGreaterThan(0);
    expect(flashcards?.querySelectorAll("svg rect").length).toBe(3);
    expect(flashcards?.textContent).toContain("Flashcards");
  });
});
