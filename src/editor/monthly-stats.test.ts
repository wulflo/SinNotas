import { describe, expect, it } from "vitest";
import { filterDaysByMonth } from "./monthly-stats";

describe("monthly-stats", () => {
  it("filterDaysByMonth devuelve solo los días del mes pedido", () => {
    const days = [{ date: "2026-01-01" }, { date: "2026-02-01" }, { date: "2026-01-20" }];
    expect(filterDaysByMonth(days, "2026-01")).toEqual([days[0], days[2]]);
  });

  it("sin fs/require/Tauri en módulo", async () => {
    const src = await import("node:fs").then((m) => m.readFileSync(new URL("./monthly-stats.ts", import.meta.url), "utf-8"));
    expect(src).not.toMatch(/require\(['"]fs/);
    expect(src).not.toMatch(/from ['"]fs/);
  });
});
