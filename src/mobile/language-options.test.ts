// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { setLanguagePreference } from "../i18n";
import { markActiveLanguageOption } from "./language-options";

function setup(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `
    <button data-action="set-lang" data-lang="auto"></button>
    <button data-action="set-lang" data-lang="es"></button>
    <button data-action="set-lang" data-lang="ko"></button>
    <button data-action="otra"></button>
    <p data-language-notice hidden></p>`;
  return root;
}

describe("markActiveLanguageOption", () => {
  it("marca solo la opción activa", () => {
    const root = setup();
    markActiveLanguageOption(root, "ko");
    const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-action='set-lang']")];
    expect(buttons.map((button) => button.classList.contains("is-active"))).toEqual([
      false,
      false,
      true,
    ]);
    expect(buttons[2].getAttribute("aria-pressed")).toBe("true");
    expect(buttons[0].getAttribute("aria-pressed")).toBe("false");
  });

  it("con «auto» marca la opción automática", () => {
    const root = setup();
    markActiveLanguageOption(root, "auto");
    expect(root.querySelector<HTMLElement>("[data-lang='auto']")?.classList.contains("is-active")).toBe(true);
  });

  it("muestra el aviso de traducción solo en ko/zh/hi", () => {
    const root = setup();
    const notice = root.querySelector<HTMLElement>("[data-language-notice]")!;
    for (const [language, expected] of [["es", true], ["en", true], ["ko", false], ["zh", false], ["hi", false]] as const) {
      setLanguagePreference(language);
      markActiveLanguageOption(root, language);
      expect(notice.hidden, `idioma ${language}`).toBe(expected);
    }
    setLanguagePreference("es");
  });
});
