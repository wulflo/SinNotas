/**
 * Contrato de paridad entre el editor de oclusiones de escritorio y el del
 * modo repaso (APK). Si se añade una capacidad aquí, el test debe fallar
 * hasta que esté implementada en ambas superficies.
 */

export interface OcclusionEditorSourceSet {
  desktopHtml: string;
  desktopTs: string;
  desktopCss: string;
  mobileTs: string;
  mobileCss: string;
}

export const OCCLUSION_EDITOR_FEATURES = [
  "group",
  "ungroup",
  "mode",
  "multiSelect",
  "sharedHelpers",
  "tokenizedIcons",
] as const;

export type OcclusionEditorFeature = (typeof OCCLUSION_EDITOR_FEATURES)[number];

/** Marcadores que deben existir en cada superficie para cada capacidad. */
const MARKERS: Record<OcclusionEditorFeature, Array<keyof OcclusionEditorSourceSet>> = {
  group: ["desktopHtml", "mobileTs"],
  ungroup: ["desktopHtml", "mobileTs"],
  mode: ["desktopHtml", "mobileTs"],
  multiSelect: ["desktopTs", "mobileTs"],
  sharedHelpers: ["desktopTs", "mobileTs"],
  tokenizedIcons: ["desktopCss", "mobileCss"],
};

const PATTERNS: Record<OcclusionEditorFeature, RegExp> = {
  group: /image-occlusion-group|data-occlusion-group/,
  ungroup: /image-occlusion-ungroup|data-occlusion-ungroup/,
  mode: /image-occlusion-mode|data-occlusion-mode/,
  multiSelect: /selectedImageOcclusionIndices|selectedIndices/,
  sharedHelpers: /assignOcclusionGroupIds|parseOcclusionMode/,
  tokenizedIcons: /--ls-icon-size|--ls-control-height-sm/,
};

/** Devuelve las capacidades que faltan en alguna superficie. */
export function missingOcclusionEditorFeatures(sources: OcclusionEditorSourceSet): string[] {
  return OCCLUSION_EDITOR_FEATURES.filter((feature) =>
    MARKERS[feature].some((key) => !PATTERNS[feature].test(sources[key]))
  );
}
