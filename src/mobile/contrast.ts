/**
 * Contraste WCAG para elegir el texto que va sobre una superficie de color
 * (por ejemplo, el degradado de acento del logo Mobile).
 */

function channelToLinear(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
}

function parseHex(hex: string): [number, number, number] | null {
  const match = /^#([\da-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = match[1];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

/** Luminancia relativa WCAG de un color `#rrggbb`. */
export function relativeLuminance(hex: string): number | null {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map(channelToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razón de contraste WCAG entre dos colores (1–21). */
export function contrastRatio(background: string, foreground: string): number {
  const a = relativeLuminance(background);
  const b = relativeLuminance(foreground);
  if (a === null || b === null) return 1;
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

/**
 * Elige el texto con mejor peor caso de contraste contra todos los colores de
 * la superficie (los extremos de un degradado). Así un acento claro y uno
 * oscuro reciben cada uno el color de texto que los hace legibles.
 */
export function bestTextOn(
  backgrounds: readonly string[],
  candidates: readonly string[] = ["#061018", "#ffffff"]
): string {
  const valid = backgrounds.filter((color) => parseHex(color) !== null);
  if (valid.length === 0) return candidates[0];
  let best = candidates[0];
  let bestScore = -1;
  for (const candidate of candidates) {
    const score = Math.min(...valid.map((background) => contrastRatio(background, candidate)));
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best;
}
