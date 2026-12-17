/**
 * Menú de comandos `/` del editor: lista filtrable, posición junto al caret,
 * navegación con teclado y despacho de la acción elegida.
 *
 * Se extrajo de `desktop.ts`; la ejecución de cada comando sigue en el editor.
 */
import { getCaretOffset, serializeEditorContent } from "../editor/content-editable";

export interface SlashMenuHost {
  /** Ejecuta el comando elegido (los ids de `SLASH_COMMANDS`). */
  executeCommand(commandId: string): void;
}

export interface SlashMenuState {
  editor: HTMLElement;
  blockId: string;
  start: number;
  end: number;
  query: string;
  selectedIndex: number;
}

export const SLASH_COMMANDS = [
  { id: "table", label: "Insertar tabla", keywords: "tabla table" },
  ...Array.from({ length: 6 }, (_, index) => ({
    id: `heading-${index + 1}`,
    label: `Encabezado H${index + 1}`,
    keywords: `heading titulo h${index + 1}`,
  })),
  { id: "image", label: "Insertar imagen / adjunto", keywords: "imagen image archivo adjunto" },
  { id: "task", label: "Alternar tarea (TODO / DOING / DONE)", keywords: "tarea task todo" },
  { id: "cloze", label: "Crear hueco Cloze", keywords: "flashcard cloze hueco" },
  { id: "insert-template", label: "Insertar plantilla", keywords: "plantilla template" },
  { id: "flashcard", label: "Crear Flashcard (#card)", keywords: "flashcard tarjeta card" },
  { id: "clear-properties", label: "Borrar propiedades del bullet", keywords: "propiedades properties clear borrar" },
  { id: "query", label: "Insertar query / consulta", keywords: "query consulta buscar búsqueda search tag etiqueta" },
  { id: "equation", label: "Insertar ecuación", keywords: "ecuación equation formula latex math" },
  { id: "occlusion", label: "Insertar imagen y crear oclusión", keywords: "imagen oclusion occlusion" },
  ...[
    ["dc2626", "rojo"],
    ["2563eb", "azul"],
    ["16a34a", "verde"],
    ["ca8a04", "amarillo"],
    ["9333ea", "morado"],
  ].flatMap(([color, name]) => [
    { id: `color-text-${color}`, label: `Texto ${name}`, keywords: `color texto ${name}` },
    { id: `color-background-${color}`, label: `Fondo ${name}`, keywords: `color fondo ${name}` },
  ]),
];

let host: SlashMenuHost | null = null;
let slashMenu: HTMLDivElement | null = null;
let slashMenuState: SlashMenuState | null = null;

export function configureSlashMenu(next: SlashMenuHost): void {
  host = next;
}

/** Estado del menú abierto, si lo hay (lo consume quien ejecuta el comando). */
export function getSlashMenuState(): SlashMenuState | null {
  return slashMenuState;
}

function getSlashMenu(): HTMLDivElement {
  if (slashMenu) return slashMenu;
  slashMenu = document.createElement("div");
  slashMenu.className = "slash-command-menu";
  slashMenu.hidden = true;
  slashMenu.setAttribute("role", "listbox");
  slashMenu.setAttribute("aria-label", "Comandos");
  document.body.appendChild(slashMenu);
  return slashMenu;
}

export function hideSlashMenu(): void {
  if (slashMenu) slashMenu.hidden = true;
  slashMenuState = null;
}

/** ¿Hay un menú `/` visible ahora mismo? */
export function isSlashMenuOpen(): boolean {
  return Boolean(slashMenu && !slashMenu.hidden);
}

/** Cierra el menú solo si pertenece a ese editor. */
export function hideSlashMenuFor(editor: HTMLElement): void {
  if (slashMenuState?.editor === editor) hideSlashMenu();
}

export function updateSlashMenu(editor: HTMLElement, blockId: string): void {
  if (document.activeElement !== editor) {
    hideSlashMenuFor(editor);
    return;
  }
  const text = serializeEditorContent(editor);
  const caret = getCaretOffset(editor);
  const beforeCaret = text.slice(0, caret);
  const match = beforeCaret.match(/(?:^|\s)\/([^\s/]*)$/);
  if (!match) {
    hideSlashMenuFor(editor);
    return;
  }
  const slashOffset = caret - match[0].length + match[0].lastIndexOf("/");
  slashMenuState = {
    editor,
    blockId,
    start: slashOffset,
    end: caret,
    query: match[1].toLowerCase(),
    selectedIndex: 0,
  };

  const menu = getSlashMenu();
  const results = SLASH_COMMANDS.filter((command) =>
    `${command.label} ${command.keywords}`.toLowerCase().includes(slashMenuState?.query || "")
  );
  menu.replaceChildren();
  if (results.length === 0) {
    const empty = document.createElement("div");
    empty.className = "slash-command-empty";
    empty.textContent = "No se encontraron comandos";
    menu.appendChild(empty);
  } else {
    results.forEach((command, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `slash-command-option${index === 0 ? " selected" : ""}`;
      button.textContent = command.label;
      button.setAttribute("role", "option");
      button.setAttribute("aria-selected", String(index === 0));
      button.addEventListener("mousedown", (event) => event.preventDefault());
      button.addEventListener("click", () => {
        if (!slashMenuState) return;
        host?.executeCommand(command.id);
      });
      menu.appendChild(button);
    });
  }
  const selection = window.getSelection();
  const caretRect = selection?.rangeCount ? selection.getRangeAt(0).getBoundingClientRect() : null;
  const editorRect = editor.getBoundingClientRect();
  const left = Math.max(8, Math.min((caretRect?.left || editorRect.left), window.innerWidth - 300));
  const top = Math.min((caretRect?.bottom || editorRect.bottom) + 6, window.innerHeight - 300);
  menu.style.left = `${left}px`;
  menu.style.top = `${Math.max(8, top)}px`;
  menu.hidden = false;
}

export function handleSlashMenuKeyDown(event: KeyboardEvent): boolean {
  if (!slashMenuState || !slashMenu || slashMenu.hidden) return false;
  const options = Array.from(slashMenu.querySelectorAll<HTMLButtonElement>(".slash-command-option"));
  if (event.key === "Escape") {
    event.preventDefault();
    hideSlashMenu();
    return true;
  }
  if ((event.key === "ArrowDown" || event.key === "ArrowUp") && options.length) {
    event.preventDefault();
    const delta = event.key === "ArrowDown" ? 1 : -1;
    slashMenuState.selectedIndex = (slashMenuState.selectedIndex + delta + options.length) % options.length;
    options.forEach((option, index) => {
      const selected = index === slashMenuState?.selectedIndex;
      option.classList.toggle("selected", selected);
      option.setAttribute("aria-selected", String(selected));
    });
    options[slashMenuState.selectedIndex].scrollIntoView({ block: "nearest" });
    return true;
  }
  if (event.key === "Enter" && options.length) {
    event.preventDefault();
    options[slashMenuState.selectedIndex].click();
    return true;
  }
  return false;
}
