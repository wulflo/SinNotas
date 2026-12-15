import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  ACCENT_COLORS,
  ACCENT_STORAGE_KEY,
  DEFAULT_ACCENT,
  THEME_STORAGE_KEY,
  isAccentColor,
  readAccentPreference,
  readThemePreference,
  writeAccentPreference,
  writeThemePreference,
} from "./appearance-preference";

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("preferencias de apariencia", () => {
  it("lee y escribe tema y acento", () => {
    const store = storage();
    expect(readThemePreference(store)).toBeNull();
    writeThemePreference(store, "dark");
    expect(store.data.get(THEME_STORAGE_KEY)).toBe("dark");
    expect(readThemePreference(store)).toBe("dark");

    expect(readAccentPreference(store)).toBeNull();
    writeAccentPreference(store, "violet");
    expect(store.data.get(ACCENT_STORAGE_KEY)).toBe("violet");
    expect(readAccentPreference(store)).toBe("violet");
  });

  it("descarta valores inválidos", () => {
    expect(readThemePreference(storage({ [THEME_STORAGE_KEY]: "auto" }))).toBeNull();
    expect(readAccentPreference(storage({ [ACCENT_STORAGE_KEY]: "magenta" }))).toBeNull();
    expect(isAccentColor("teal")).toBe(true);
    expect(isAccentColor("magenta")).toBe(false);
    expect(isAccentColor(null)).toBe(false);
  });

  it("las muestras del HTML coinciden con la lista compartida", () => {
    const html = readFileSync(fileURLToPath(new URL("../../index.html", import.meta.url)), "utf8");
    const ids = [...html.matchAll(/data-accent-option="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.sort()).toEqual(ACCENT_COLORS.map((accent) => accent.id).sort());
    expect(ACCENT_COLORS.some((accent) => accent.id === DEFAULT_ACCENT)).toBe(true);
  });
});
