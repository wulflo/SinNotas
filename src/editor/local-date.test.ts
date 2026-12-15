import { describe, expect, it } from "vitest";
import { localDateKey } from "./local-date";

describe("localDateKey", () => {
  it("formatea con ceros a la izquierda", () => {
    expect(localDateKey(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(localDateKey(new Date(2026, 11, 14))).toBe("2026-12-14");
  });

  it("usa la fecha actual por defecto", () => {
    const now = new Date();
    expect(localDateKey()).toBe(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    );
  });
});
