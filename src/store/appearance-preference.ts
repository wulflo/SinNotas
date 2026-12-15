/**
 * Preferencias de apariencia compartidas por Desktop y Mobile: tema y color de
 * acento. Los ids deben coincidir con las muestras de `index.html`.
 */
export const THEME_STORAGE_KEY = "sinnotas-theme";
export const ACCENT_STORAGE_KEY = "sinnotas-accent";

export type ThemePreference = "light" | "dark";

export const ACCENT_COLORS = [
  { id: "blue", label: "Azul" },
  { id: "green", label: "Verde" },
  { id: "violet", label: "Violeta" },
  { id: "amber", label: "Ámbar" },
  { id: "rose", label: "Rosa" },
  { id: "cyan", label: "Cian" },
  { id: "teal", label: "Turquesa" },
  { id: "indigo", label: "Índigo" },
  { id: "orange", label: "Naranja" },
  { id: "fuchsia", label: "Fucsia" },
  { id: "gray", label: "Gris" },
] as const;

export type AccentColor = (typeof ACCENT_COLORS)[number]["id"];

export const DEFAULT_ACCENT: AccentColor = "teal";

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function isAccentColor(value: string | null | undefined): value is AccentColor {
  return ACCENT_COLORS.some((accent) => accent.id === value);
}

export function readThemePreference(storage: PreferenceStorage): ThemePreference | null {
  const stored = storage.getItem(THEME_STORAGE_KEY);
  return stored === "light" || stored === "dark" ? stored : null;
}

export function writeThemePreference(
  storage: PreferenceStorage,
  theme: ThemePreference
): void {
  storage.setItem(THEME_STORAGE_KEY, theme);
}

export function readAccentPreference(storage: PreferenceStorage): AccentColor | null {
  const stored = storage.getItem(ACCENT_STORAGE_KEY);
  return isAccentColor(stored) ? stored : null;
}

export function writeAccentPreference(
  storage: PreferenceStorage,
  accent: AccentColor
): void {
  storage.setItem(ACCENT_STORAGE_KEY, accent);
}
