// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  FLASHCARD_INCLUDED_PAGES_KEY,
  FLASHCARD_PAGE_LIST_MAX,
  FLASHCARD_PAGE_SCOPE_KEY,
  parsePageList,
  readPageScopeSettings,
  writePageScopeSettings,
} from "./flashcard-page-scope";

describe("flashcard-page-scope", () => {
  beforeEach(() => localStorage.clear());

  it("parsea una nota por línea, recortando y deduplicando", () => {
    expect(parsePageList("  Uno \n\ndos\nUno\n  dos  \n")).toEqual(["Uno", "dos"]);
    expect(parsePageList(null)).toEqual([]);
    const many = Array.from({ length: FLASHCARD_PAGE_LIST_MAX + 10 }, (_, index) => `n-${index}`).join("\n");
    expect(parsePageList(many)).toHaveLength(FLASHCARD_PAGE_LIST_MAX);
  });

  it("guarda y lee el ámbito con sus listas", () => {
    expect(readPageScopeSettings()).toEqual({ scope: "all", included: [], excluded: [] });
    writePageScopeSettings({ scope: "whitelist", included: ["A", "B"], excluded: ["C"] });
    expect(readPageScopeSettings()).toEqual({
      scope: "whitelist",
      included: ["A", "B"],
      excluded: ["C"],
    });
    expect(localStorage.getItem(FLASHCARD_PAGE_SCOPE_KEY)).toBe("whitelist");
    expect(localStorage.getItem(FLASHCARD_INCLUDED_PAGES_KEY)).toBe("A\nB");
  });

  it("un ámbito desconocido cae en «all»", () => {
    localStorage.setItem(FLASHCARD_PAGE_SCOPE_KEY, "raro");
    expect(readPageScopeSettings().scope).toBe("all");
  });
});
