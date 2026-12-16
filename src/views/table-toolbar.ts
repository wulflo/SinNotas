/**
 * Barra de herramientas de una tabla Markdown del editor: botones agrupados
 * de insertar/mover/borrar fila y columna. Se extrajo de `desktop.ts`; la
 * edición real del bloque la resuelve el host.
 */
import type { TableEditAction } from "../editor/markdown-table";

export interface TableToolbarHost {
  /** Ejecuta la acción sobre la tabla indicada. */
  onAction(action: TableEditAction, table: HTMLTableElement): void;
}

export function createTableToolbar(table: HTMLTableElement, host: TableToolbarHost): HTMLDivElement {
  const toolbar = document.createElement("div");
  toolbar.className = "table-toolbar";
  toolbar.dataset.editorUi = "true";
  toolbar.contentEditable = "false";
  toolbar.setAttribute("role", "toolbar");
  toolbar.setAttribute("aria-label", "Editar tabla");

  // Agrupados por contexto (insertar / mover / borrar), como recomiendan las
  // guías de Tiptap y Lexical: los controles se agrupan con separadores y
  // nunca tapan la tabla que se está editando.
  // Etiquetas cortas (iniciales) para que los 8 controles quepan en una fila;
  // el título/aria-label conserva la descripción completa y accesible.
  const actions: Array<{ action: TableEditAction; label: string; title: string; group: string }> = [
    { action: "add-row-below", label: "+F", title: "Añadir fila debajo", group: "add" },
    { action: "add-col-right", label: "+C", title: "Añadir columna a la derecha", group: "add" },
    { action: "move-row-up", label: "↑F", title: "Mover fila arriba", group: "move" },
    { action: "move-row-down", label: "↓F", title: "Mover fila abajo", group: "move" },
    { action: "move-col-left", label: "←C", title: "Mover columna a la izquierda", group: "move" },
    { action: "move-col-right", label: "C→", title: "Mover columna a la derecha", group: "move" },
    { action: "delete-row", label: "−F", title: "Eliminar fila", group: "delete" },
    { action: "delete-col", label: "−C", title: "Eliminar columna", group: "delete" },
  ];

  let previousGroup: string | null = null;
  for (const { action, label, title, group } of actions) {
    if (previousGroup !== null && previousGroup !== group) {
      const separator = document.createElement("span");
      separator.className = "table-toolbar-separator";
      separator.setAttribute("aria-hidden", "true");
      toolbar.appendChild(separator);
    }
    previousGroup = group;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "table-toolbar-button";
    button.textContent = label;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      event.stopPropagation();
    });
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      host.onAction(action, table);
    });
    toolbar.appendChild(button);
  }
  return toolbar;
}
