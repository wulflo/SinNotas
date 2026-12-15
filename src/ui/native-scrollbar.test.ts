// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { syncNativeScrollbarTheme } from "./native-scrollbar";

describe("syncNativeScrollbarTheme", () => {
  it("fuera de Tauri no hace nada ni lanza", () => {
    expect(() => syncNativeScrollbarTheme()).not.toThrow();
  });
});
