/** Tope y paso del zoom del repaso de oclusiones (1×: tamaño normal). */
export const OCCLUSION_ZOOM_MIN = 1;
export const OCCLUSION_ZOOM_MAX = 4;
export const OCCLUSION_ZOOM_STEP = 0.25;

/** Acota el zoom al rango soportado; un valor no finito cae al mínimo. */
export function clampOcclusionZoom(value: number): number {
  if (!Number.isFinite(value)) return OCCLUSION_ZOOM_MIN;
  return Math.max(OCCLUSION_ZOOM_MIN, Math.min(OCCLUSION_ZOOM_MAX, value));
}
