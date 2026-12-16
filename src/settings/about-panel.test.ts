// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import packageInfo from "../../package.json";
import { configureAboutPanel, showAboutPanel } from "./about-panel";

describe("showAboutPanel", () => {
  it("escribe la versión de la aplicación en el nodo del panel", () => {
    const version = document.createElement("strong");
    configureAboutPanel({ getVersionElement: () => version });

    showAboutPanel();

    expect(version.textContent).toBe(packageInfo.version);
  });

  it("no falla si el panel no está montado", () => {
    configureAboutPanel({ getVersionElement: () => null });
    expect(() => showAboutPanel()).not.toThrow();
  });
});
