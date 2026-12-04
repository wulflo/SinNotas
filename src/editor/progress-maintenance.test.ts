import { describe, expect, it } from "vitest";
import {
  detectProgressCorruption,
  repairProgressFile,
  statusOf,
} from "./progress-maintenance";
import { REVIEW_STATS_HEADER, serializeReviewStats } from "./review-stats";
import { FOCUS_STATS_HEADER } from "./pomodoro-stats";
import { REVIEW_RING_HEADER, serializeReviewRing, type ReviewRingEvent } from "./review-ring";

const REVIEW_LINE = "2026-12-03|dev-a|24|0|" + Array.from({ length: 24 }, (_, h) => `${h}/1/0`).join(",");
const FOCUS_LINE = "2026-12-03|dev-a|60|1|" + Array.from({ length: 24 }, (_, h) => `${h}/${h === 9 ? 60 : 0}`).join(",");

function ringLine(index: number): string {
  const event: ReviewRingEvent = {
    id: `r-${index}`,
    at: `2026-12-03T09:${String(index).padStart(2, "0")}:00.000Z`,
    updatedAt: `2026-12-03T09:${String(index).padStart(2, "0")}:00.000Z`,
    date: "2026-12-03",
    deviceId: "dev-a",
    pageId: "p-1",
    blockId: "b-1",
    cardId: "fc-basic-p-1-b-1",
    rating: 3,
    before: {},
    after: {},
    state: "applied",
  };
  return serializeReviewRing({ version: 1, events: [event] }).split("\n")[1];
}

describe("mantenimiento puro de progreso", () => {
  it("clasifica missing, ok y corrupt reusando los parse", () => {
    expect(statusOf("review", null)).toBe("missing");
    expect(statusOf("review", `${REVIEW_STATS_HEADER}\n`)).toBe("ok");
    expect(statusOf("review", `${REVIEW_STATS_HEADER}\nlinea-invalida\n`)).toBe("corrupt");
    expect(statusOf("focus", `${FOCUS_STATS_HEADER}\n${FOCUS_LINE}\n`)).toBe("ok");
    expect(statusOf("ring", "basura")).toBe("corrupt");
  });

  it("detecta todos los archivos con su estado", () => {
    const report = detectProgressCorruption([
      { file: "a", kind: "review", contents: null },
      { file: "b", kind: "focus", contents: `${FOCUS_STATS_HEADER}\n` },
      { file: "c", kind: "ring", contents: "basura" },
    ]);
    expect(report.map((entry) => entry.status)).toEqual(["missing", "ok", "corrupt"]);
  });

  it("regenera review conservando solo líneas válidas y recalculando totales", () => {
    const repaired = repairProgressFile(
      "review",
      `${REVIEW_STATS_HEADER}\n${REVIEW_LINE}\nlinea-invalida\n`
    );
    expect(repaired.entries).toBe(1);
    expect(repaired.text).toBe(
      serializeReviewStats({
        version: 1,
        days: [
          {
            date: "2026-12-03",
            deviceId: "dev-a",
            applied: 24,
            undone: 0,
            hours: Array.from({ length: 24 }, () => ({ applied: 1, undone: 0 })),
          },
        ],
      })
    );
    expect(statusOf("review", repaired.text)).toBe("ok");
  });

  it("regenera focus con la cabecera y las líneas buenas", () => {
    const repaired = repairProgressFile(
      "focus",
      `${FOCUS_STATS_HEADER}\n${FOCUS_LINE}\nmal\n`
    );
    expect(repaired.entries).toBe(1);
    expect(statusOf("focus", repaired.text)).toBe("ok");
  });

  it("el ring regenerado se recorta a 10 y es honesto con los descartes", () => {
    const events = Array.from({ length: 12 }, (_, index) => ringLine(index));
    const repaired = repairProgressFile("ring", `${REVIEW_RING_HEADER}\n${events.join("\n")}\n`);
    expect(repaired.entries).toBe(10);
    expect(statusOf("ring", repaired.text)).toBe("ok");
    expect(repaired.text).not.toContain("r-0");
  });
});
