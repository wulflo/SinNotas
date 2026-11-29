import { describe, expect, it } from "vitest";
import { parseFocusLog } from "./focus-log";

const now = new Date(2026, 10, 28, 12).getTime();

function raw(entries: unknown[]): string {
  return JSON.stringify({ version: 1, entries });
}

function valid(id: string, date: string, seconds = 1500) {
  return {
    id,
    date,
    at: `${date}T09:00:00`,
    updatedAt: `${date}T09:00:00`,
    seconds,
  };
}

describe("parseFocusLog", () => {
  it("descarta entradas corruptas y acumula solo tramos válidos", () => {
    const parsed = parseFocusLog(raw([
      valid("a", "2026-11-28", 1500),
      { ...valid("b", "2026-11-28"), seconds: 0 },
      { ...valid("c", "2026-11-28"), date: "no-fecha" },
      null,
    ]), now);
    expect(parsed.entries.map((entry) => entry.id)).toEqual(["a"]);
    expect(parsed.entries[0].seconds).toBe(1500);
  });

  it("para el mismo id gana la actualización más reciente", () => {
    const parsed = parseFocusLog(raw([
      { ...valid("a", "2026-11-27"), seconds: 600, updatedAt: "2026-11-27T10:00:00" },
      { ...valid("a", "2026-11-27"), seconds: 900, updatedAt: "2026-11-27T11:00:00" },
    ]), now);
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.entries[0].seconds).toBe(900);
  });

  it("trata JSON corrupto o vacío como diario vacío", () => {
    expect(parseFocusLog("no json").entries).toEqual([]);
    expect(parseFocusLog(null).entries).toEqual([]);
  });
});
