// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import { createTableToolbar } from "./table-toolbar";

function table(): HTMLTableElement {
  const element = document.createElement("table");
  element.className = "markdown-block-table";
  element.innerHTML = "<thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody>";
  document.body.appendChild(element);
  return element;
}

describe("createTableToolbar", () => {
  it("crea los 8 botones agrupados con separadores", () => {
    const toolbar = createTableToolbar(table(), { onAction: vi.fn() });
    expect(toolbar.className).toBe("table-toolbar");
    expect(toolbar.contentEditable).toBe("false");
    expect(toolbar.querySelectorAll(".table-toolbar-button")).toHaveLength(8);
    // Tres grupos → dos separadores.
    expect(toolbar.querySelectorAll(".table-toolbar-separator")).toHaveLength(2);
  });

  it("despacha la acción con su tabla al pulsar un botón", () => {
    const onAction = vi.fn();
    const element = table();
    const toolbar = createTableToolbar(element, { onAction });
    const button = toolbar.querySelector<HTMLButtonElement>('[aria-label="Eliminar fila"]');
    button?.click();
    expect(onAction).toHaveBeenCalledWith("delete-row", element);
  });

  it("no roba el foco de la celda al pulsar (mousedown preventDefault)", () => {
    const toolbar = createTableToolbar(table(), { onAction: vi.fn() });
    const event = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    toolbar.querySelector<HTMLButtonElement>(".table-toolbar-button")?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});
