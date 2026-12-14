/**
 * Helpers puros de la superficie Mobile, extraídos de `review-app.ts`.
 */
import { isTauri } from "@tauri-apps/api/core";
import { currentLanguage } from "../i18n";
import type { FSRSRating } from "../editor/fsrs";
import type { ImageOcclusionRegion, PageData } from "../types";

/** Hex → HSL para derivar matices sin depender de `oklch(from …)`. */
export function hexToHsl(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = (hue * 60 + 360) % 360;
  }
  const lightness = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  return [hue, Math.round(saturation * 100), Math.round(lightness * 100)];
}

/** Fecha local `YYYY-MM-DD` → texto corto en el idioma de la interfaz. */
export function formatTaskDateKey(dateKey: string): string {
  return new Date(`${dateKey}T00:00:00`).toLocaleDateString(currentLanguage(), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function sameStringArray(left: string[] | null, right: string[] | null): boolean {
  if (left === null || right === null) return left === right;
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** Copia profunda de notas para trabajar sin mutar la bóveda en memoria. */
export function clonePages(pages: PageData[]): PageData[] {
  return JSON.parse(JSON.stringify(pages)) as PageData[];
}

export function cloneOcclusionRegion(region: ImageOcclusionRegion): ImageOcclusionRegion {
  return {
    ...region,
    ...(region.points ? { points: region.points.map(({ x, y }) => ({ x, y })) } : {}),
  };
}

/** Acentos disponibles en Mobile (el id se guarda en `sinnotas-accent`). */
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
export const DEFAULT_ACCENT = "teal" as const;

export function isAccentColor(value: string | null | undefined): value is AccentColor {
  return ACCENT_COLORS.some((accent) => accent.id === value);
}

/** Orden y clases de los cuatro botones de calificación. */
export const RATING_BUTTONS: Array<{ rating: FSRSRating; label: string; className: string }> = [
  { rating: 1, label: "Otra vez", className: "again" },
  { rating: 2, label: "Difícil", className: "hard" },
  { rating: 3, label: "Bien", className: "good" },
  { rating: 4, label: "Fácil", className: "easy" },
];

/** ¿Corre dentro de la APK de Android? (Tauri + plataforma) */
export function isAndroidRuntime(): boolean {
  const platform = (import.meta.env.TAURI_ENV_PLATFORM || "").toLowerCase();
  return isTauri() && (platform === "android" || /android/i.test(navigator.userAgent));
}

/** Elemento obligatorio de la plantilla Mobile; falla con mensaje claro. */
export function requireElement<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Falta el elemento ${selector} en la vista móvil.`);
  return element;
}
