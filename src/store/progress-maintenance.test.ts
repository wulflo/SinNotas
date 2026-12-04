import { describe, expect, it, vi } from "vitest";
import {
  detectProgressProblems,
  repairProgressProblems,
  type ProgressMaintenanceBackend,
} from "./progress-maintenance";
import type { ProgressFileSnapshot } from "../editor/progress-maintenance";
import { REVIEW_STATS_HEADER } from "../editor/review-stats";

const VALID = `${REVIEW_STATS_HEADER}\n`;
const BROKEN = `${REVIEW_STATS_HEADER}\nlinea-invalida\n`;

function backend(files: ProgressFileSnapshot[], failsFor?: string): ProgressMaintenanceBackend {
  return {
    list: vi.fn(async () => files),
    write: vi.fn(async (file: string) => {
      if (file === failsFor) throw new Error("disco lleno");
    }),
  };
}

describe("orquestación de mantenimiento de progreso", () => {
  it("detecta sin escribir nada", async () => {
    const service = backend([
      { file: "bueno", kind: "review", contents: VALID },
      { file: "roto", kind: "review", contents: BROKEN },
    ]);
    expect((await detectProgressProblems(service)).map((entry) => entry.status)).toEqual([
      "ok",
      "corrupt",
    ]);
    expect(service.write).not.toHaveBeenCalled();
  });

  it("repara solo el corrupto y deja intacto el sano", async () => {
    const service = backend([
      { file: "bueno", kind: "review", contents: VALID },
      { file: "roto", kind: "review", contents: BROKEN },
    ]);
    const report = await repairProgressProblems(service);
    expect(report.corrupt.map((entry) => entry.file)).toEqual(["roto"]);
    expect(report.repaired).toHaveLength(1);
    expect(report.repaired[0].after).toBe(VALID);
    expect(service.write).toHaveBeenCalledTimes(1);
    expect(service.write).toHaveBeenCalledWith("roto", VALID);
  });

  it("restaura el backup si falla una escritura", async () => {
    const service = backend(
      [
        { file: "roto-a", kind: "review", contents: BROKEN },
        { file: "roto-b", kind: "review", contents: BROKEN },
      ],
      "roto-b"
    );
    const report = await repairProgressProblems(service);
    expect(report.errors[0]).toContain("disco lleno");
    expect(report.repaired).toEqual([]);
    expect(service.write).toHaveBeenCalledWith("roto-a", BROKEN);
    expect(service.write).toHaveBeenCalledWith("roto-a", VALID);
  });
});
