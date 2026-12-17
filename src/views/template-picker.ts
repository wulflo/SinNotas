/**
 * Selector y gestor de plantillas: buscador, colecciones jerárquicas con sus
 * subcolecciones y acciones por plantilla (insertar, cambiar colección,
 * eliminar). Se abre desde el menú `/`, el menú de texto del editor y el atajo
 * configurable.
 */
import type { PageData } from "../types";
import { translate } from "../i18n";
import {
  deleteCollectionValue,
  listTemplatePages,
  renameCollectionValue,
  setTemplateCollection,
  templateCollection,
  templateCollectionPath,
  templateCollectionTree,
} from "./templates";

export interface TemplatePickerHost {
  /** Array vivo de páginas: se relee después de cada acción. */
  pages: readonly PageData[];
  onPick: (template: PageData) => void;
  savePage: (page: PageData) => Promise<void>;
  deletePage: (page: PageData) => Promise<void> | void;
  notify: (message: string) => void;
  confirm: (message: string, confirmLabel: string) => Promise<boolean>;
  /** Pide una colección (admite subcolecciones con «/»); null si se cancela. */
  promptCollection: (initial: string, title: string) => Promise<string | null>;
}

const ICONS = {
  rename: ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"],
  trash: ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"],
  insert: ["M12 5v14", "M5 12h14"],
  plus: ["M12 5v14", "M5 12h14"],
};

function icon(name: keyof typeof ICONS): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of ICONS[name]) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  return svg;
}

function iconButton(action: keyof typeof ICONS, label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "template-picker-icon-btn";
  button.setAttribute("aria-label", label);
  button.title = label;
  button.appendChild(icon(action));
  return button;
}

export function openTemplatePicker(host: TemplatePickerHost): void {
  const overlay = document.createElement("div");
  // Por debajo del diálogo global de la app (z-index 2500): los prompts de
  // nombre se abren encima y no detrás del selector.
  overlay.className = "all-pages-modal-overlay m3-scrim template-picker-overlay";
  const dialog = document.createElement("div");
  dialog.className = "app-dialog m3-surface all-pages-modal template-picker";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "template-picker-title");

  const heading = document.createElement("h2");
  heading.className = "m3-dialog-title";
  heading.id = "template-picker-title";
  heading.textContent = translate("Insertar plantilla");

  const search = document.createElement("input");
  search.type = "search";
  search.className = "template-picker-search";
  search.placeholder = translate("Buscar plantilla…");
  search.setAttribute("aria-label", translate("Buscar plantilla…"));

  const body = document.createElement("div");
  body.className = "template-picker-body";

  const actions = document.createElement("div");
  actions.className = "app-dialog-actions";
  const newCollection = document.createElement("button");
  newCollection.type = "button";
  newCollection.className = "font-option-btn template-picker-new-collection";
  newCollection.textContent = translate("Nueva colección");
  newCollection.title = translate("Se guarda al asignar una plantilla");
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "font-option-btn";
  closeButton.textContent = translate("Cerrar");
  actions.append(newCollection, closeButton);

  dialog.append(heading, search, body, actions);
  overlay.appendChild(dialog);

  /** Colecciones creadas en esta sesión que aún no tienen plantillas. */
  const sessionCollections = new Set<string>();
  let dragPageId: string | null = null;

  const close = (): void => {
    overlay.remove();
    document.removeEventListener("keydown", onKeydown, true);
  };
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };
  document.addEventListener("keydown", onKeydown, true);
  overlay.addEventListener("mousedown", (event) => {
    if (event.target === overlay) close();
  });
  closeButton.addEventListener("click", close);

  newCollection.addEventListener("click", () => {
    void (async () => {
      const value = await host.promptCollection("", translate("Nueva colección"));
      if (value === null) return;
      const path = value.trim().replace(/^\/+|\/+$/g, "");
      if (!path) return;
      sessionCollections.add(path);
      render();
    })();
  });

  const clearGroupDrop = (): void => {
    body
      .querySelectorAll(".template-picker-group.is-drop-target")
      .forEach((element) => element.classList.remove("is-drop-target"));
  };

  const assignCollection = async (pageId: string, path: string): Promise<void> => {
    const page = host.pages.find((candidate) => candidate.id === pageId);
    if (!page) return;
    setTemplateCollection(page, path);
    await host.savePage(page);
    sessionCollections.delete(path);
    render();
  };

  const renameCollection = async (path: string): Promise<void> => {
    const next = await host.promptCollection(path, translate("Renombrar colección"));
    if (next === null) return;
    const target = next.trim().replace(/^\/+|\/+$/g, "");
    if (!target || target === path) return;
    for (const page of host.pages) {
      const updated = renameCollectionValue(templateCollection(page), path, target);
      if (updated === null) continue;
      setTemplateCollection(page, updated);
      await host.savePage(page);
    }
    host.notify(`${translate("Colección renombrada:")} ${target}`);
    render();
  };

  const deleteCollection = async (path: string): Promise<void> => {
    const confirmed = await host.confirm(
      `${translate("Se borrará la colección")} "${path}". ${translate("Sus plantillas no se borrarán: quedarán sin colección o en una colección superior.")}`,
      translate("Borrar colección")
    );
    if (!confirmed) return;
    for (const page of host.pages) {
      const updated = deleteCollectionValue(templateCollection(page), path);
      if (updated === null) continue;
      setTemplateCollection(page, updated);
      await host.savePage(page);
    }
    host.notify(`${translate("Colección borrada:")} ${path}`);
    render();
  };

  const editTemplateCollection = async (page: PageData): Promise<void> => {
    const value = await host.promptCollection(
      templateCollection(page) ?? "",
      translate("Colección de la plantilla")
    );
    if (value === null) return;
    setTemplateCollection(page, value);
    await host.savePage(page);
    render();
  };

  const deleteTemplate = async (page: PageData): Promise<void> => {
    const confirmed = await host.confirm(
      `${translate("¿Eliminar la plantilla")} "${page.title}"?`,
      translate("Eliminar")
    );
    if (!confirmed) return;
    await host.deletePage(page);
    render();
  };

  const templateRow = (template: PageData, depth: number): HTMLElement => {
    const row = document.createElement("div");
    row.className = "template-picker-item";
    row.draggable = true;
    row.addEventListener("dragstart", (event) => {
      dragPageId = template.id;
      row.classList.add("is-dragging");
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", template.id);
      }
    });
    row.addEventListener("dragend", () => {
      dragPageId = null;
      row.classList.remove("is-dragging");
      clearGroupDrop();
    });
    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "template-picker-insert";
    insert.style.paddingLeft = `${10 + depth * 16}px`;
    insert.title = template.title;
    const label = document.createElement("span");
    label.className = "template-picker-title";
    label.textContent = template.title;
    insert.appendChild(label);
    insert.addEventListener("click", () => {
      close();
      host.onPick(template);
    });
    const tools = document.createElement("div");
    tools.className = "template-picker-item-actions";
    const collectionButton = iconButton("folder", translate("Cambiar colección"));
    collectionButton.addEventListener("click", () => void editTemplateCollection(template));
    const deleteButton = iconButton("trash", translate("Eliminar plantilla"));
    deleteButton.addEventListener("click", () => void deleteTemplate(template));
    tools.append(collectionButton, deleteButton);
    row.append(insert, tools);
    return row;
  };

  const createSubcollection = async (parent: string): Promise<void> => {
    // Se prefija el padre para escribir solo el nombre del hijo; «/» anida más.
    const value = await host.promptCollection(
      `${parent}/`,
      translate("Nueva subcolección")
    );
    if (value === null) return;
    const path = value.trim().replace(/^\/+|\/+$/g, "");
    if (!path || path === parent) return;
    sessionCollections.add(path);
    render();
  };

  const groupRow = (path: string, name: string, depth: number, total: number): HTMLElement => {
    const row = document.createElement("div");
    row.className = "template-picker-group";
    row.style.paddingLeft = `${8 + depth * 16}px`;
    const label = document.createElement("span");
    label.className = "template-picker-group-name";
    label.textContent = name;
    const count = document.createElement("span");
    count.className = "template-picker-group-count";
    count.textContent = String(total);
    const tools = document.createElement("div");
    tools.className = "template-picker-group-actions";
    // El grupo «Sin colección» no se renombra ni se borra.
    if (path) {
      const create = iconButton("plus", translate("Nueva subcolección"));
      create.addEventListener("click", () => void createSubcollection(path));
      const rename = iconButton("rename", translate("Renombrar colección"));
      rename.addEventListener("click", () => void renameCollection(path));
      const remove = iconButton("trash", translate("Borrar colección"));
      remove.addEventListener("click", () => void deleteCollection(path));
      tools.append(create, rename, remove);
    }
    row.append(label, count, tools);

    // Destino de arrastre: una plantilla soltada aquí se asigna a esta colección.
    row.addEventListener("dragover", (event) => {
      if (!dragPageId) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      clearGroupDrop();
      row.classList.add("is-drop-target");
    });
    row.addEventListener("dragleave", () => row.classList.remove("is-drop-target"));
    row.addEventListener("drop", (event) => {
      event.preventDefault();
      const pageId = dragPageId ?? event.dataTransfer?.getData("text/plain");
      clearGroupDrop();
      if (pageId) void assignCollection(pageId, path);
    });
    return row;
  };

  const empty = document.createElement("p");
  empty.className = "template-picker-empty";
  empty.textContent = translate(
    "No hay plantillas guardadas. Convierte una nota en plantilla desde Todas las páginas."
  );

  const matches = (page: PageData, query: string): boolean =>
    !query || `${page.title} ${templateCollection(page) ?? ""}`.toLowerCase().includes(query);

  function render(): void {
    const query = search.value.trim().toLowerCase();
    const templates = listTemplatePages(host.pages);
    const visible = templates.filter((page) => matches(page, query));
    body.replaceChildren();

    if (templates.length === 0) {
      body.appendChild(empty);
      return;
    }

    // Totales por subárbol para el contador de cada colección.
    const counts = new Map<string, number>();
    for (const template of visible) {
      const segments = templateCollectionPath(template);
      for (let index = 1; index <= segments.length; index += 1) {
        const path = segments.slice(0, index).join("/");
        counts.set(path, (counts.get(path) ?? 0) + 1);
      }
    }
    const tree = templateCollectionTree(host.pages);
    const nodeByPath = new Map(tree.map((node) => [node.path, node]));

    // Colecciones recién creadas sin plantillas todavía (duran la sesión
    // hasta que alguna plantilla se asigne a ellas). Se pintan también sus
    // ancestros y, como en el árbol real, cada padre va seguido de sus hijos.
    const expanded = new Set<string>(nodeByPath.keys());
    for (const path of sessionCollections) {
      const segments = path.split("/");
      for (let index = 1; index <= segments.length; index += 1) {
        expanded.add(segments.slice(0, index).join("/"));
      }
    }
    const childrenOf = new Map<string, string[]>();
    for (const path of expanded) {
      const parent = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      const siblings = childrenOf.get(parent) ?? [];
      siblings.push(path);
      childrenOf.set(parent, siblings);
    }
    for (const siblings of childrenOf.values()) {
      siblings.sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
      );
    }
    const ordered: string[] = [];
    const walk = (parent: string): void => {
      for (const path of childrenOf.get(parent) ?? []) {
        ordered.push(path);
        walk(path);
      }
    };
    walk("");

    for (const path of ordered) {
      const node = nodeByPath.get(path);
      const depth = path.split("/").length - 1;
      const total = counts.get(path) ?? 0;
      if (query && total === 0) continue;
      body.appendChild(groupRow(path, path.split("/").pop()!, depth, total));
      for (const template of node?.templates ?? []) {
        if (matches(template, query)) {
          body.appendChild(templateRow(template, depth + 1));
        }
      }
    }

    const uncategorized = visible.filter(
      (template) => templateCollectionPath(template).length === 0
    );
    if (uncategorized.length > 0) {
      body.appendChild(groupRow("", translate("Sin colección"), 0, uncategorized.length));
      for (const template of uncategorized) body.appendChild(templateRow(template, 1));
    }
  }
  search.addEventListener("input", render);
  render();
  document.body.appendChild(overlay);
  search.focus();
}
