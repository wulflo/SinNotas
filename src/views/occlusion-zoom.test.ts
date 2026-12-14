import { describe, expect, it } from "vitest";
import {
  OCCLUSION_ZOOM_MAX,
  OCCLUSION_ZOOM_MIN,
  OCCLUSION_ZOOM_STEP,
  clampOcclusionZoom,
} from "./occlusion-zoom";

describe("clampOcclusionZoom", () => {
  it("acota al rango y cae al mínimo con valores no finitos", () => {
    expect(clampOcclusionZoom(0)).toBe(OCCLUSION_ZOOM_MIN);
    expect(clampOcclusionZoom(99)).toBe(OCCLUSION_ZOOM_MAX);
    expect(clampOcclusionZoom(2.5)).toBe(2.5);
    expect(clampOcclusionZoom(Number.NaN)).toBe(OCCLUSION_ZOOM_MIN);
  });

  it("el paso cabe dentro del rango", () => {
    expect(OCCLUSION_ZOOM_STEP).toBeGreaterThan(0);
    expect(OCCLUSION_ZOOM_MIN + OCCLUSION_ZOOM_STEP).toBeLessThanOrEqual(OCCLUSION_ZOOM_MAX);
  });
});
