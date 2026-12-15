// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { applyPageFormat, formatSelection } from "./page-format";

describe("formatSelection", () => {
  it("envuelve la selección y la conserva", () => {
    expect(formatSelection("hola mundo", 0, 4, "bold")).toEqual({
      value: "**hola** mundo",
      selectionStart: 2,
      selectionEnd: 6,
    });
    expect(formatSelection("hola", 0, 4, "strike").value).toBe("~~hola~~");
  });

  it("sin selección deja el caret dentro de los delimitadores", () => {
    const result = formatSelection("hola", 2, 2, "italic");
    expect(result.value).toBe("*hola*");
    expect(result.selectionStart).toBe(result.value.length - 1);
    expect(result.selectionEnd).toBe(result.selectionStart);
  });
});

describe("applyPageFormat", () => {
  it("actualiza el textarea y emite input", () => {
    const textarea = document.createElement("textarea");
    textarea.value = "hola";
    textarea.setSelectionRange(0, 4);
    let inputEvents = 0;
    textarea.addEventListener("input", () => {
      inputEvents += 1;
    });
    applyPageFormat(textarea, "underline");
    expect(textarea.value).toBe("<u>hola</u>");
    expect(inputEvents).toBe(1);
  });
});
