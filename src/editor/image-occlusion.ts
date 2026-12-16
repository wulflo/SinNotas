import type { ImageOcclusionRegion, OcclusionMode } from "../types";

/**
 * Lógica compartida de oclusiones de imagen.
 *
 * La usan tanto la vista de escritorio como la APK de repaso. Las regiones se
 * leen únicamente de la propiedad `image-occlusions::` del bloque y se validan
 * antes de dibujarlas, de modo que un Markdown manipulado no pueda inyectar
 * coordenadas, colores o contenido SVG arbitrario.
 */

/**
 * Relación alto/ancho a partir de la cual la pista de una oclusión se escribe
 * en vertical. 2.5 evita girar clozes casi cuadrados; 3 sería más conservador.
 */
const OCCLUSION_VERTICAL_HINT_RATIO = 2.5;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Valida y normaliza una región de oclusión. */
export function normalizeImageOcclusionRegion(
  region: unknown
): ImageOcclusionRegion | null {
  if (!region || typeof region !== "object") return null;
  const candidate = region as Partial<ImageOcclusionRegion>;
  const isValid =
    typeof candidate.source === "string" &&
    candidate.source.trim().length > 0 &&
    isFiniteNumber(candidate.x) &&
    isFiniteNumber(candidate.y) &&
    isFiniteNumber(candidate.width) &&
    isFiniteNumber(candidate.height) &&
    candidate.width > 0 &&
    candidate.height > 0;
  if (!isValid) return null;

  const normalized: ImageOcclusionRegion = {
    source: candidate.source!.trim(),
    x: candidate.x!,
    y: candidate.y!,
    width: candidate.width!,
    height: candidate.height!,
  };
  if (candidate.shape === "rect" || candidate.shape === "ellipse" || candidate.shape === "polygon") {
    normalized.shape = candidate.shape;
  }
  if (isFiniteNumber(candidate.rotation)) {
    normalized.rotation = candidate.rotation;
  }
  if (typeof candidate.color === "string" && /^#[\da-f]{6}$/i.test(candidate.color)) {
    normalized.color = candidate.color;
  }
  if (typeof candidate.hint === "string") {
    normalized.hint = candidate.hint.slice(0, 200);
  }
  if (Number.isInteger(candidate.cId) && (candidate.cId as number) >= 1 && (candidate.cId as number) <= 1000) {
    normalized.cId = candidate.cId as number;
  }
  if (
    Array.isArray(candidate.points) &&
    candidate.points.every((point) =>
      point &&
      isFiniteNumber(point.x) &&
      isFiniteNumber(point.y)
    )
  ) {
    normalized.points = candidate.points.map(({ x, y }) => ({ x, y }));
  }
  return normalized;
}

/** Extrae las oclusiones declaradas en el contenido Markdown de un bloque. */
export function parseImageOcclusions(content: string): ImageOcclusionRegion[] {
  const match = content.match(/(?:^|\n)\s*image-occlusions::\s*(\[[^\n]*\])/i);
  if (!match) return [];

  try {
    const parsed: unknown = JSON.parse(match[1]);
    if (!Array.isArray(parsed)) throw new Error("El valor no es una lista.");
    return parsed.flatMap((region) => {
      const normalized = normalizeImageOcclusionRegion(region);
      return normalized ? [normalized] : [];
    });
  } catch (error) {
    console.error("No se pudieron leer las oclusiones de imagen de un bloque:", error);
    return [];
  }
}

/** Modo de la tarjeta: por defecto se oculta solo una región («Hide One»). */
export function parseOcclusionMode(content: string): OcclusionMode {
  const match = content.match(/(?:^|\n)[ \t]*occlusion-mode::[ \t]*(hide-one|hide-all)\b/i);
  return match?.[1]?.toLowerCase() === "hide-all" ? "hide-all" : "hide-one";
}

/** Escribe `occlusion-mode::` junto a `image-occlusions::`, sin duplicarlo. */
export function setOcclusionModeInContent(content: string, mode: OcclusionMode): string {
  const line = `occlusion-mode:: ${mode}`;
  const pattern = /(^|\n)([ \t]*)occlusion-mode::[^\n]*/i;
  if (pattern.test(content)) return content.replace(pattern, (_all, nl: string, indent: string) => `${nl}${indent}${line}`);
  const imageProperty = content.match(/(^|\n)([ \t]*)image-occlusions::[^\n]*/i);
  if (imageProperty?.index !== undefined) {
    const indent = imageProperty[2] || "";
    return `${content.slice(0, imageProperty.index + imageProperty[1].length)}${indent}${line}\n${content.slice(imageProperty.index + imageProperty[1].length)}`;
  }
  return `${content.replace(/\n?$/, "")}\n${line}`;
}

/** Reemplaza toda la propiedad `image-occlusions::` por la lista dada. */
export function replaceImageOcclusionsInContent(content: string, regions: readonly ImageOcclusionRegion[]): string {
  const line = `image-occlusions:: ${JSON.stringify(regions)}`;
  const pattern = /(^|\n)([ \t]*)image-occlusions::[^\n]*/i;
  if (pattern.test(content)) {
    return content.replace(pattern, (_all, nl: string, indent: string) => `${nl}${indent}${line}`);
  }
  return `${content.replace(/\n?$/, "")}\n${line}`;
}

/** Clave de grupo: `cId` compartido, o la geometría para regiones heredadas. */
export function occlusionGroupKey(region: ImageOcclusionRegion): string {
  if (typeof region.cId === "number") return `c${region.cId}`;
  return `geom:${JSON.stringify([region.source, region.x, region.y, region.width, region.height, region.shape || "rect", region.rotation || 0])}`;
}

/**
 * Máscaras que debe pintar la tarjeta en cada cara.
 * - `hide-one`: solo el grupo preguntado en la pregunta; nada en la respuesta.
 * - `hide-all`: todos en la pregunta; en la respuesta siguen ocultos los
 *   grupos distintos al preguntado («Hide All, Guess One»).
 */
export function selectOcclusionMasks(
  all: readonly ImageOcclusionRegion[],
  active: ImageOcclusionRegion | undefined,
  mode: OcclusionMode,
  revealed: boolean
): ImageOcclusionRegion[] {
  if (!active) return revealed ? [] : [...all];
  const activeKey = occlusionGroupKey(active);
  if (mode === "hide-all") {
    return revealed
      ? all.filter((region) => occlusionGroupKey(region) !== activeKey)
      : [...all];
  }
  return revealed ? [] : all.filter((region) => occlusionGroupKey(region) === activeKey);
}

/** Asigna cIds secuenciales a las regiones que aún no tienen grupo. */
export function assignOcclusionGroupIds(regions: ImageOcclusionRegion[]): ImageOcclusionRegion[] {
  const used = new Set(regions.map((region) => region.cId).filter((id): id is number => typeof id === "number"));
  let next = 1;
  return regions.map((region) => {
    if (typeof region.cId === "number") return region;
    while (used.has(next)) next += 1;
    used.add(next);
    return { ...region, cId: next };
  });
}

function clampNumber(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

/**
 * Redondea a 4 casas decimales. Evita que el redondeo de floating-point haga
 * que el tamaño guardado difiera del que el usuario dibujó con el cursor.
 */
function roundRegionValue(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * Mantiene una región dentro de la imagen y con un tamaño mínimo usable.
 * Se aplica al editar coordenadas desde la APK para que ni un gesto ni un dato
 * manipulado puedan producir máscaras fuera del lienzo.
 */
/** Escala para pintar una imagen dentro de una caja sin agrandarla nunca.
 *  Sirve para que el editor de oclusiones no estire imágenes pequeñas ni
 *  desborde el viewport con imágenes grandes (las máscaras son relativas). */
export function occlusionFitScale(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number
): number {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)
    || naturalWidth <= 0 || naturalHeight <= 0) return 1;
  if (!Number.isFinite(maxWidth) || !Number.isFinite(maxHeight)) return 1;
  const availableWidth = Math.max(0, maxWidth);
  const availableHeight = Math.max(0, maxHeight);
  if (availableWidth === 0 || availableHeight === 0) return 1;
  return Math.min(1, availableWidth / naturalWidth, availableHeight / naturalHeight);
}

export function clampImageOcclusionRegion(
  region: ImageOcclusionRegion
): ImageOcclusionRegion {
  const width = roundRegionValue(clampNumber(region.width, 0.02, 1));
  const height = roundRegionValue(clampNumber(region.height, 0.02, 1));
  const x = roundRegionValue(clampNumber(region.x, 0, 1 - width));
  const y = roundRegionValue(clampNumber(region.y, 0, 1 - height));
  return normalizeImageOcclusionRegion({
    ...region,
    x,
    y,
    width,
    height,
    points: region.points?.map((point) => ({
      x: roundRegionValue(clampNumber(point.x, 0, 1)),
      y: roundRegionValue(clampNumber(point.y, 0, 1)),
    })),
  }) ?? region;
}

/**
 * Reemplaza una única región de la propiedad `image-occlusions::`.
 *
 * - Solo modifica la región que coincide con `current` (misma geometría y
 *   fuente), no el texto del bloque ni las propiedades FSRS.
 * - Conserva el resto de regiones y las entradas inválidas ya existentes.
 * - Si no hay una propiedad válida o no hay coincidencia, devuelve el contenido
 *   original sin cambios (el llamador puede detectarlo y avisar).
 */
export function updateImageOcclusionInContent(
  content: string,
  current: ImageOcclusionRegion,
  updated: ImageOcclusionRegion,
  preferredIndex = -1
): string {
  const propertyMatch = content.match(
    /(^|\n)([ \t]*)image-occlusions::\s*(\[[^\n]*\])/i
  );
  if (!propertyMatch || propertyMatch.index === undefined) return content;

  let rawRegions: unknown;
  try {
    rawRegions = JSON.parse(propertyMatch[3]);
  } catch {
    return content;
  }
  if (!Array.isArray(rawRegions)) return content;

  const normalized = rawRegions.map((region) => normalizeImageOcclusionRegion(region));
  const preferred = preferredIndex >= 0 ? normalized[preferredIndex] : null;
  const index =
    preferred &&
    preferred.source === current.source &&
    occlusionRegionsMatch(preferred, current)
      ? preferredIndex
      : normalized.findIndex(
          (region) =>
            region !== null &&
            region.source === current.source &&
            occlusionRegionsMatch(region, current)
        );
  if (index < 0) return content;

  const safeUpdated = normalizeImageOcclusionRegion({
    ...updated,
    source: current.source,
  });
  if (!safeUpdated) return content;

  rawRegions[index] = safeUpdated;
  const newline = propertyMatch[1] || "";
  const indentation = propertyMatch[2] || "";
  const replacement = `${newline}${indentation}image-occlusions:: ${JSON.stringify(rawRegions)}`;
  const start = propertyMatch.index;
  return content.slice(0, start) + replacement + content.slice(start + propertyMatch[0].length);
}

export function occlusionRegionsMatch(
  left: ImageOcclusionRegion,
  right: ImageOcclusionRegion
): boolean {
  return (
    left === right ||
    (
      left.source === right.source &&
      left.x === right.x &&
      left.y === right.y &&
      left.width === right.width &&
      left.height === right.height &&
      (left.shape || "rect") === (right.shape || "rect") &&
      (left.rotation || 0) === (right.rotation || 0) &&
      // Dos polígonos iguales en geometría pero con puntos o pista distintos
      // son regiones diferentes: sin esto se editaba/borraba la primera.
      JSON.stringify(left.points ?? []) === JSON.stringify(right.points ?? []) &&
      (left.color ?? "") === (right.color ?? "") &&
      (left.hint ?? "") === (right.hint ?? "") &&
      (left.cId ?? 0) === (right.cId ?? 0)
    )
  );
}

/**
 * Dibuja las máscaras SVG de una tarjeta de oclusión. Todos los atributos SVG
 * se asignan con `setAttribute` a partir de valores numéricos/validados; nunca
 * se interpola HTML del usuario.
 *
 * `fill` (repaso) hace que el `<svg>` ocupe el 100 % del contenedor en lugar
 * de su tamaño intrínseco (el del dibujo original). Así, si después la imagen
 * crece por zoom o por un ajuste de ventana, la capa se estira a la vez y las
 * máscaras —definidas como fracciones— siguen tapando exactamente su zona.
 */
/**
 * Oscurece un color hex mezclándolo con negro: el contorno de una máscara
 * necesita contrastar con su propio relleno.
 */
function darkenHexColor(hex: string, amount = 0.35): string | null {
  if (!/^#[\da-f]{6}$/i.test(hex)) return null;
  const value = hex.slice(1);
  const channels = [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
  const darkened = channels.map((channel) =>
    Math.round(channel * (1 - amount)).toString(16).padStart(2, "0")
  );
  return `#${darkened.join("")}`;
}

export function appendOcclusionMasks(
  layer: HTMLElement,
  regions: ImageOcclusionRegion[],
  imageElement?: HTMLImageElement,
  className = "image-occlusion-mask",
  highlightedRegion?: ImageOcclusionRegion | ImageOcclusionRegion[],
  fill = false
): void {
  const svgNamespace = "http://www.w3.org/2000/svg";
  // Antes de que cargue la imagen clientWidth es 0: caer al layer evita un
  // viewBox "0 0 0 0" que dejaría las máscaras en posiciones imposibles.
  const imageWidth = imageElement?.clientWidth ?? 0;
  const imageHeight = imageElement?.clientHeight ?? 0;
  const viewWidth = imageWidth > 0 ? imageWidth : (layer.clientWidth || 1000);
  const viewHeight = imageHeight > 0 ? imageHeight : (layer.clientHeight || 1000);
  const svg = document.createElementNS(svgNamespace, "svg");
  svg.classList.add("image-occlusion-layer");
  svg.setAttribute("viewBox", `0 0 ${viewWidth} ${viewHeight}`);
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  if (fill) {
    // Un SVG es un elemento reemplazado: con `inset: 0` pero sin tamaño
    // explícito usa las dimensiones del viewBox y no se estira con la imagen.
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
  }

  regions.forEach((region) => {
    const highlighted = highlightedRegion
      ? Array.isArray(highlightedRegion) ? highlightedRegion : [highlightedRegion]
      : [];
    const isQuestionTarget = highlighted.some((candidate) => occlusionRegionsMatch(candidate, region));
    const color = isQuestionTarget
      ? "#ef4444"
      : region.color && /^#[\da-f]{6}$/i.test(region.color)
        ? region.color
        : "#4ade80";
    const shape = region.shape || "rect";
    const mask = document.createElementNS(
      svgNamespace,
      shape === "ellipse" ? "ellipse" : shape === "polygon" ? "polygon" : "rect"
    );
    mask.classList.add(className);
    if (isQuestionTarget) mask.classList.add("image-occlusion-mask-question");

    if (shape === "ellipse") {
      mask.setAttribute("cx", String((region.x + region.width / 2) * viewWidth));
      mask.setAttribute("cy", String((region.y + region.height / 2) * viewHeight));
      mask.setAttribute("rx", String(region.width * viewWidth / 2));
      mask.setAttribute("ry", String(region.height * viewHeight / 2));
    } else if (shape === "polygon") {
      const points = region.points?.length
        ? region.points
        : [
          { x: region.x, y: region.y },
          { x: region.x + region.width, y: region.y },
          { x: region.x + region.width, y: region.y + region.height },
          { x: region.x, y: region.y + region.height },
        ];
      mask.setAttribute("points", points.map(({ x, y }) => `${x * viewWidth},${y * viewHeight}`).join(" "));
    } else {
      mask.setAttribute("x", String(region.x * viewWidth));
      mask.setAttribute("y", String(region.y * viewHeight));
      mask.setAttribute("width", String(region.width * viewWidth));
      mask.setAttribute("height", String(region.height * viewHeight));
    }

    const centerX = (region.x + region.width / 2) * viewWidth;
    const centerY = (region.y + region.height / 2) * viewHeight;
    mask.setAttribute("transform", `rotate(${region.rotation || 0} ${centerX} ${centerY})`);
    mask.setAttribute("fill", color);
    // El contorno de la máscara usa el color de la región (un tono más oscuro
    // para leerse sobre el relleno) en lugar del blanco fijo del CSS. La
    // máscara de pregunta conserva su estilo y resplandor propios.
    const stroke = isQuestionTarget ? null : darkenHexColor(color);
    mask.setAttribute("style", stroke ? `fill:${color};stroke:${stroke}` : `fill:${color}`);
    mask.setAttribute("data-region", JSON.stringify(region));
    svg.appendChild(mask);

    if (region.hint) {
      const hint = document.createElementNS(svgNamespace, "text");
      hint.classList.add("image-occlusion-hint");
      hint.setAttribute("x", String(centerX));
      hint.setAttribute("y", String(centerY));
      hint.setAttribute("text-anchor", "middle");
      hint.setAttribute("dominant-baseline", "middle");
      hint.setAttribute("transform", `rotate(${region.rotation || 0} ${centerX} ${centerY})`);

      const regionWidth = Math.max(1, region.width * viewWidth);
      const regionHeight = Math.max(1, region.height * viewHeight);
      // Solo un cloze claramente vertical (alto ≥ 2× ancho) escribe en vertical;
      // uno casi cuadrado o algo más alto sigue en horizontal.
      if (regionHeight >= regionWidth * OCCLUSION_VERTICAL_HINT_RATIO) {
        // Cloze vertical: el texto se escribe en vertical aprovechando el alto.
        hint.style.writingMode = "vertical-rl";
        hint.style.textOrientation = "mixed";
        hint.style.fontSize = `${Math.max(8, Math.min(14, regionWidth / 2))}px`;
        hint.textContent = region.hint;
      } else {
        // Ajusta el texto al ancho del cloze por palabras, sin desbordar.
        const fontSize = Math.max(8, Math.min(14, regionWidth / 10));
        hint.style.fontSize = `${fontSize}px`;
        const maxChars = Math.max(4, Math.floor(regionWidth / (fontSize * 0.55)));
        const lines: string[] = [];
        let line = "";
        for (const word of region.hint.split(/\s+/).filter(Boolean)) {
          const candidate = line ? `${line} ${word}` : word;
          if (candidate.length > maxChars && line) {
            lines.push(line);
            line = word;
          } else {
            line = candidate;
          }
        }
        if (line) lines.push(line);
        const lineHeight = fontSize * 1.2;
        const maxLines = Math.max(1, Math.floor(regionHeight / lineHeight));
        const visible = lines.slice(0, maxLines);
        if (lines.length > maxLines && visible.length > 0) {
          visible[visible.length - 1] = `${visible[visible.length - 1]}…`;
        }
        const offsetY = -((visible.length - 1) * lineHeight) / 2;
        visible.forEach((text, index) => {
          const tspan = document.createElementNS(svgNamespace, "tspan");
          tspan.setAttribute("x", String(centerX));
          tspan.setAttribute("y", String(centerY + offsetY + index * lineHeight));
          tspan.textContent = text;
          hint.appendChild(tspan);
        });
      }
      svg.appendChild(hint);
    }
  });

  layer.appendChild(svg);
}

/** Índices que muestran tiradores: toda la selección, incluidos los grupos. */
export function occlusionHandleIndices(
  selectedIndices: ReadonlySet<number>,
  primaryIndex: number | null
): number[] {
  if (selectedIndices.size > 0) return Array.from(selectedIndices).sort((a, b) => a - b);
  return primaryIndex === null ? [] : [primaryIndex];
}

/** Marco envolvente de cada grupo con 2 o más regiones (mismo `cId`). */
export interface OcclusionGroupFrame {
  cId: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export function occlusionGroupFrames(
  regions: readonly ImageOcclusionRegion[]
): OcclusionGroupFrame[] {
  const groups = new Map<number, ImageOcclusionRegion[]>();
  regions.forEach((region) => {
    if (typeof region.cId !== "number") return;
    const group = groups.get(region.cId) ?? [];
    group.push(region);
    groups.set(region.cId, group);
  });
  return Array.from(groups.entries())
    .filter(([, group]) => group.length >= 2)
    .map(([cId, group]) => {
      const x = Math.min(...group.map((region) => region.x));
      const y = Math.min(...group.map((region) => region.y));
      const right = Math.max(...group.map((region) => region.x + region.width));
      const bottom = Math.max(...group.map((region) => region.y + region.height));
      return { cId, x, y, width: right - x, height: bottom - y };
    })
    .sort((a, b) => a.cId - b.cId);
}

/** Siguiente `cId` libre: el mayor usado + 1. */
export function nextOcclusionGroupId(regions: readonly ImageOcclusionRegion[]): number {
  return regions.reduce((max, region) => Math.max(max, region.cId ?? 0), 0) + 1;
}

/** Agrupa las regiones indicadas bajo un mismo `cId` (el primero existente o uno nuevo). */
export function groupOcclusionRegions(
  regions: readonly ImageOcclusionRegion[],
  indices: readonly number[]
): ImageOcclusionRegion[] {
  if (indices.length < 2) return regions.map((region) => ({ ...region }));
  const chosen = new Set(indices);
  const existing = indices
    .map((index) => regions[index]?.cId)
    .find((id): id is number => typeof id === "number");
  const cId = existing ?? nextOcclusionGroupId(regions);
  return regions.map((region, index) => chosen.has(index) ? { ...region, cId } : { ...region });
}

/** Quita el `cId` a las regiones indicadas sin alterar su geometría. */
export function ungroupOcclusionRegions(
  regions: readonly ImageOcclusionRegion[],
  indices: readonly number[]
): ImageOcclusionRegion[] {
  const chosen = new Set(indices);
  return regions.map((region, index) => {
    if (!chosen.has(index) || typeof region.cId !== "number") return { ...region };
    const { cId: _cId, ...ungrouped } = region;
    return ungrouped as ImageOcclusionRegion;
  });
}

/** Escribe las oclusiones de una imagen en el contenido Markdown del bloque.
 * Conserva el texto visible (incluida la imagen y su texto) y las demás
 * propiedades; solo reemplaza la línea `image-occlusions::` de esa imagen. */
export function saveBlockImageOcclusionsInContent(
  content: string,
  source: string,
  regions: readonly ImageOcclusionRegion[]
): string {
  const eol = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const merged = [
    ...parseImageOcclusions(content).filter((region) => region.source !== source),
    ...regions.map((region) => clampImageOcclusionRegion({ ...region, source })),
  ];
  const index = lines.findIndex((line) => /^\s*image-occlusions::/i.test(line));
  const property = merged.length > 0
    ? `${index >= 0 ? (lines[index].match(/^\s*/)?.[0] ?? "") : ""}image-occlusions:: ${JSON.stringify(merged)}`
    : null;
  if (index >= 0) {
    if (property === null) lines.splice(index, 1);
    else lines[index] = property;
  } else if (property !== null) {
    lines.push(property);
  }
  // No reordenar nunca el contenido: la imagen y sus propiedades deben
  // permanecer exactamente donde estaban para no parecer desaparecidas.
  return lines.join(eol);
}
