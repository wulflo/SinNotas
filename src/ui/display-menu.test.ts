// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MENU_CLOSE_MS,
  closeDisplayMenu,
  openDisplayMenu,
  replayAnimation,
} from "./display-menu";

beforeEach(() => {
  window.matchMedia = (() => ({ matches: false })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("menús flotantes", () => {
  it("abre con el display pedido y la clase de animación", () => {
    const element = document.createElement("div");
    openDisplayMenu(element, "flex");
    expect(element.style.display).toBe("flex");
    expect(element.classList.contains("is-menu-opening")).toBe(true);
  });

  it("cierra tras el retardo y deja display none", () => {
    vi.useFakeTimers();
    const element = document.createElement("div");
    openDisplayMenu(element, "flex");
    closeDisplayMenu(element);
    expect(element.classList.contains("is-menu-closing")).toBe(true);
    expect(element.style.display).toBe("flex");
    vi.advanceTimersByTime(MENU_CLOSE_MS);
    expect(element.style.display).toBe("none");
    expect(element.classList.contains("is-menu-closing")).toBe(false);
  });

  it("no duplica el cierre pendiente", () => {
    vi.useFakeTimers();
    const element = document.createElement("div");
    openDisplayMenu(element, "block");
    closeDisplayMenu(element);
    closeDisplayMenu(element);
    vi.advanceTimersByTime(MENU_CLOSE_MS);
    expect(element.style.display).toBe("none");
  });

  it("replayAnimation reinicia la clase", () => {
    const element = document.createElement("div");
    element.classList.add("is-opening");
    replayAnimation(element, "is-opening");
    expect(element.classList.contains("is-opening")).toBe(true);
  });
});
