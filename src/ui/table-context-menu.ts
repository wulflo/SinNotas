/**
 * Menú contextual de las tablas Markdown del editor. Extraído de `desktop.ts`.
 */

export interface TableContextMenuHost {
  /** Ejecuta la acción elegida (y cierra el menú). */
  onAction(action: string): void;
}

let menu: HTMLDivElement | null = null;

export function getTableContextMenu(host: TableContextMenuHost): HTMLDivElement {
  if (menu) return menu;
  menu = document.createElement("div");
  menu.className = "custom-context-menu table-context-menu";
  menu.innerHTML = `
    <div class="menu-item" data-action="add-row-above">
      <span>Añadir fila arriba</span>
    </div>
    <div class="menu-item" data-action="add-row-below">
      <span>Añadir fila abajo</span>
    </div>
    <div class="menu-item" data-action="delete-row">
      <span>Eliminar fila</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="add-col-left">
      <span>Añadir columna izquierda</span>
    </div>
    <div class="menu-item" data-action="add-col-right">
      <span>Añadir columna derecha</span>
    </div>
    <div class="menu-item" data-action="delete-col">
      <span>Eliminar columna</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="move-row-up">
      <span>Mover fila arriba</span>
    </div>
    <div class="menu-item" data-action="move-row-down">
      <span>Mover fila abajo</span>
    </div>
    <div class="menu-item" data-action="move-col-left">
      <span>Mover columna izquierda</span>
    </div>
    <div class="menu-item" data-action="move-col-right">
      <span>Mover columna derecha</span>
    </div>
    <div class="menu-divider"></div>
    <div class="menu-item" data-action="fmt:bold">
      <span>Negrita</span>
    </div>
    <div class="menu-item" data-action="fmt:italic">
      <span>Cursiva</span>
    </div>
    <div class="menu-item" data-action="fmt:underline">
      <span>Subrayado</span>
    </div>
    <div class="menu-item" data-action="fmt:strike">
      <span>Tachado</span>
    </div>
    <div class="menu-item" data-action="fmt:code">
      <span>Código</span>
    </div>
    <div class="menu-item" data-action="fmt:cloze">
      <span>Cloze</span>
    </div>
    <div class="menu-item" data-action="fmt:clear">
      <span>Quitar formato</span>
    </div>
  `;
  document.body.appendChild(menu);

  menu.querySelectorAll<HTMLDivElement>(".menu-item").forEach((item) => {
    item.addEventListener("click", () => {
      const action = item.dataset.action;
      if (action) host.onAction(action);
    });
  });

  return menu;
}

