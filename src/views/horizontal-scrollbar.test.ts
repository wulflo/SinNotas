import { describe, expect, it } from "vitest";
import { horizontalThumbMetrics } from "./horizontal-scrollbar";

describe("horizontalThumbMetrics", () => {
  it("no se muestra sin desbordamiento", () => {
    expect(horizontalThumbMetrics(500, 500, 0, 300)).toEqual({
      visible: false,
      thumbLength: 0,
      thumbOffset: 0,
      maxScrollLeft: 0,
    });
    expect(horizontalThumbMetrics(500, 900, 0, 0).visible).toBe(false);
  });

  it("el asa es proporcional y recorre el carril completo", () => {
    const start = horizontalThumbMetrics(500, 1000, 0, 300);
    expect(start.visible).toBe(true);
    expect(start.thumbLength).toBe(150);
    expect(start.thumbOffset).toBe(0);
    expect(start.maxScrollLeft).toBe(500);

    const middle = horizontalThumbMetrics(500, 1000, 250, 300);
    expect(middle.thumbOffset).toBe(75);

    const end = horizontalThumbMetrics(500, 1000, 500, 300);
    expect(end.thumbOffset).toBe(150);
  });

  it("acota el desplazamiento y respeta el asa mínima", () => {
    const beyond = horizontalThumbMetrics(500, 1000, 9999, 300);
    expect(beyond.thumbOffset).toBe(150);

    const tiny = horizontalThumbMetrics(100, 10_000, 0, 300, 24);
    expect(tiny.thumbLength).toBe(24);
  });
});
