// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  configureSlashMenu,
  getSlashMenuState,
  handleSlashMenuKeyDown,
  hideSlashMenu,
  updateSlashMenu,
} from "./slash-menu";

const executeCommand = vi.fn();

function editorWith(text: string): HTMLElement {
  const editor = document.createElement("div");
  editor.className = "block-editor";
  editor.contentEditable = "true";
  editor.textContent = text;
  document.body.appendChild(editor);
  editor.focus();
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  return editor;
}

const menu = (): HTMLElement => document.querySelector(".slash-command-menu") as HTMLElement;
const options = (): HTMLButtonElement[] =>
  [...document.querySelectorAll<HTMLButtonElement>(".slash-command-option")];

beforeEach(() => {
  document.querySelectorAll(".block-editor").forEach((editor) => editor.remove());
  vi.clearAllMocks();
  configureSlashMenu({ executeCommand });
  hideSlashMenu();
});

describe("menú de comandos /", () => {
  it("filtra comandos por la consulta y abre el menú", () => {
    updateSlashMenu(editorWith("/tab"), "b1");
    expect(getSlashMenuState()?.query).toBe("tab");
    expect(menu().hidden).toBe(false);
    expect(options()[0].textContent).toBe("Insertar tabla");
  });

  it("ejecuta el comando elegido al hacer clic", () => {
    updateSlashMenu(editorWith("/tab"), "b1");
    options()[0].click();
    expect(executeCommand).toHaveBeenCalledWith("table");
  });

  it("navega con flechas y ejecuta con Enter", () => {
    updateSlashMenu(editorWith("/"), "b1");
    const down = new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true });
    expect(handleSlashMenuKeyDown(down)).toBe(true);
    const enter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    expect(handleSlashMenuKeyDown(enter)).toBe(true);
    expect(executeCommand).toHaveBeenCalledTimes(1);
    expect(typeof executeCommand.mock.calls[0][0]).toBe("string");
  });

  it("Escape cierra el menú", () => {
    updateSlashMenu(editorWith("/"), "b1");
    const escape = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(handleSlashMenuKeyDown(escape)).toBe(true);
    expect(menu().hidden).toBe(true);
    expect(getSlashMenuState()).toBeNull();
  });

  it("sin `/` antes del caret no abre el menú", () => {
    updateSlashMenu(editorWith("texto normal"), "b1");
    expect(menu().hidden).toBe(true);
  });
});
