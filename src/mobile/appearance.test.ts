import { describe, expect, it } from "vitest";
import { drawerTone, systemTheme } from "./appearance";

describe("systemTheme", () => {
  it("traduce la preferencia del sistema", () => {
    expect(systemTheme(true)).toBe("light");
    expect(systemTheme(false)).toBe("dark");
  });
});

describe("drawerTone", () => {
  it("rota el matiz 5° por índice y da la vuelta", () => {
    expect(drawerTone("#ff0000", 0)).toBe("hsl(0 100% 50%)");
    expect(drawerTone("#ff0000", 1)).toBe("hsl(5 100% 50%)");
    expect(drawerTone("#ff0000", 72)).toBe("hsl(0 100% 50%)");
  });
});
