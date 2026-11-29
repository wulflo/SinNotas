import { describe, expect, it } from "vitest";
import { entriesOutsideLogScope } from "./log-scope";

const entries = [
  { at: "2024-12-15T09:00:00" },
  { at: "2025-12-15T09:00:00" },
  { at: "2026-01-15T09:00:00" },
  { at: "2026-11-28T09:00:00" },
];

describe("entriesOutsideLogScope", () => {
  it("previous borra años anteriores y conserva el año presente", () => {
    expect(entriesOutsideLogScope(entries, "previous", 2026).map((e) => e.at)).toEqual([
      "2026-01-15T09:00:00",
      "2026-11-28T09:00:00",
    ]);
  });

  it("current borra solo el año presente", () => {
    expect(entriesOutsideLogScope(entries, "current", 2026).map((e) => e.at)).toEqual([
      "2024-12-15T09:00:00",
      "2025-12-15T09:00:00",
    ]);
  });

  it("all borra todo", () => {
    expect(entriesOutsideLogScope(entries, "all", 2026)).toEqual([]);
  });
});
