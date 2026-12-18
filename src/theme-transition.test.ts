// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyThemeChange } from "./theme-transition";

afterEach(() => {
  document.documentElement.classList.remove("theme-switching");
  delete (document as unknown as { startViewTransition?: unknown }).startViewTransition;
  vi.restoreAllMocks();
});

describe("cambio de tema sin jank", () => {
  it("aplica el cambio con las transiciones apagadas y las reactiva", () => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    let duringApply = false;
    applyThemeChange(() => {
      duringApply = document.documentElement.classList.contains("theme-switching");
    });
    expect(duringApply).toBe(true);
    expect(document.documentElement.classList.contains("theme-switching")).toBe(false);
  });

  it("usa View Transitions cuando el WebView las soporta y limpia al terminar", async () => {
    let finishTransition!: () => void;
    const finished = new Promise<void>((resolve) => {
      finishTransition = resolve;
    });
    const startViewTransition = vi.fn((callback: () => void) => {
      callback();
      return { finished };
    });
    Object.defineProperty(document, "startViewTransition", {
      value: startViewTransition,
      configurable: true,
    });

    let applied = false;
    applyThemeChange(() => {
      applied = true;
    });

    expect(startViewTransition).toHaveBeenCalledTimes(1);
    expect(applied).toBe(true);
    expect(document.documentElement.classList.contains("theme-switching")).toBe(true);

    finishTransition();
    await finished;
    await Promise.resolve();
    expect(document.documentElement.classList.contains("theme-switching")).toBe(false);
  });
});
