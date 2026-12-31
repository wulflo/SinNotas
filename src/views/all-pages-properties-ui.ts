import type { PageData } from "../types";
import { translate } from "../i18n";
import { fold } from "../store/content-search";
import type { VaultVersionView } from "../store/vault";
import { migrateSelect } from "./custom-select";
import {
  BUILTIN_FILTER_PROPERTIES,
  appendToFilterGroup,
  builtinFilterPropertyLabel,
  compileFilterRegex,
  createFilterId,
  emptyFilterGroup,
  filterTreeLeaves,
  filterTreeRegexErrors,
  normalizeFilterTree,
  pagePropertyValue,
  removeFilterNode,
  updateAllPagesYamlProperty,
  updateFilterTree,
  type AllPagesFilterNode,
  type AllPagesPropertyFilter,
  type AllPagesPropertyFilterOperator,
} from "./all-pages-properties";
import { isSameFilterTree } from "./all-pages-filter-library";
import {
  AllPagesPropertyIndex,
  ALL_PAGES_PROPERTY_RESULTS_CHUNK,
} from "./all-pages-property-index";
import type {
  AllPagesPropertyType,
  AllPagesSavedFilter,
  AllPagesSavedView,
} from "./all-pages-view-config";

export interface AllPagesPropertiesUiHost {
  getPages(): PageData[];
  getVersionView?(): VaultVersionView;
  getPropertyColumns(): string[];
  addPropertyColumn(key: string, type: AllPagesPropertyType): boolean;
  removePropertyColumn(key: string): void;
  refreshAllPagesView(): void;
  getFilterTree(): AllPagesFilterNode;
  setFilterTree(tree: AllPagesFilterNode): void;
  getSavedViews(): AllPagesSavedView[];
  getActiveViewId(): string | null;
  selectSavedView(id: string | null): void;
  saveCurrentView(name: string): void;
  /** Crea siempre una vista nueva con el nombre y el árbol actuales. */
  saveNewView(name: string): void;
  deleteSavedView(id: string): void;
  getSavedFilters(): AllPagesSavedFilter[];
  /** Crea (sin id) o actualiza (con id) un filtro guardado; devuelve la entidad. */
  upsertSavedFilter(name: string, tree: AllPagesFilterNode, id?: string): AllPagesSavedFilter;
  deleteSavedFilter(id: string): void;
  /**
   * Conflicto de filtro compartido → «solo esta vista»: desvincula el filtro
   * referenciado de la vista activa y copia el árbol editado como condiciones
   * propias, sin modificar el filtro guardado.
   */
  copyFilterIntoActiveViewOnly(filterId: string, editedTree: AllPagesFilterNode): void;
  savePageFrontmatter(
    pageId: string,
    expectedFrontmatter: string[],
    nextFrontmatter: string[]
  ): Promise<void>;
  notify(message: string): void;
}

let host: AllPagesPropertiesUiHost | null = null;
let activeModalClose: (() => void) | null = null;
const propertyIndex = new AllPagesPropertyIndex();

/** Claves disponibles, servidas por el índice con epochs (sin hidratar notas). */
function currentPropertyKeys(): string[] {
  return propertyIndex.update(host?.getPages() || [], host?.getVersionView?.());
}

const OPERATOR_LABELS: Record<AllPagesPropertyFilterOperator, string> = {
  equals: "Es igual a",
  "not-equals": "No es igual a",
  contains: "Contiene",
  "not-contains": "No contiene",
  matches: "Coincide con (regex)",
  "is-empty": "Está vacío",
  "is-not-empty": "No está vacío",
};

function makeElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

export function makeModal(
  title: string,
  description?: string,
  acceptLabel = translate("Guardar"),
  acceptType: "submit" | "button" = "submit",
  onClose?: () => void
): {
  overlay: HTMLDivElement;
  form: HTMLFormElement;
  body: HTMLDivElement;
  error: HTMLParagraphElement;
  close(): void;
} {
  activeModalClose?.();
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const overlay = makeElement("div", "all-pages-modal-overlay m3-scrim");
  const form = makeElement("form", "app-dialog m3-surface all-pages-modal");
  form.setAttribute("role", "dialog");
  form.setAttribute("aria-modal", "true");
  form.setAttribute("aria-labelledby", "all-pages-modal-title");

  const heading = makeElement("h2", "m3-dialog-title", title);
  heading.id = "all-pages-modal-title";
  form.appendChild(heading);
  if (description) {
    form.appendChild(makeElement("p", "all-pages-modal-description", description));
  }
  const body = makeElement("div", "all-pages-modal-body");
  form.appendChild(body);
  const error = makeElement("p", "all-pages-modal-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  form.appendChild(error);
  const actions = makeElement("div", "app-dialog-actions");
  const cancel = makeElement("button", "font-option-btn", translate("Cancelar"));
  cancel.type = "button";
  const accept = makeElement("button", "btn-primary", acceptLabel);
  accept.type = acceptType;
  actions.append(cancel, accept);
  form.appendChild(actions);
  overlay.appendChild(form);

  const close = (): void => {
    form.querySelectorAll<HTMLSelectElement>("select").forEach((select) => {
      migrateSelect(select)?.close();
    });
    overlay.remove();
    if (activeModalClose === close) activeModalClose = null;
    onClose?.();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
  activeModalClose = close;
  if (acceptType === "button") accept.addEventListener("click", close);
  cancel.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  form.addEventListener("submit", (event) => event.preventDefault());
  document.body.appendChild(overlay);

  return { overlay, form, body, error, close };
}

function makeLabeledSelect(
  id: string,
  labelText: string,
  options: Array<{ value: string; label: string }>
): { wrapper: HTMLDivElement; select: HTMLSelectElement } {
  const wrapper = makeElement("div", "all-pages-modal-field");
  const label = makeElement("label", undefined, labelText);
  label.htmlFor = id;
  const select = makeElement("select");
  select.id = id;
  options.forEach(({ value, label: text }) => {
    const option = makeElement("option", undefined, text);
    option.value = value;
    select.appendChild(option);
  });
  wrapper.append(label, select);
  return { wrapper, select };
}

function operatorLabel(operator: AllPagesPropertyFilterOperator): string {
  return translate(OPERATOR_LABELS[operator]);
}

function filterSummary(filter: AllPagesPropertyFilter): string {
  const value = ["is-empty", "is-not-empty"].includes(filter.operator)
    ? ""
    : ` ${filter.value}`;
  // Dentro de la frase el operador va en minúscula inicial; el desplegable de
  // operadores conserva su etiqueta capitalizada.
  const operator = operatorLabel(filter.operator);
  const lowerOperator = operator.charAt(0).toLocaleLowerCase() + operator.slice(1);
  return `${filter.key} ${lowerOperator}${value}`;
}

/** Id de la primera hoja del árbol que coincide con el filtro. */
function firstFilterLeafId(
  root: AllPagesFilterNode,
  target: AllPagesPropertyFilter
): string | null {
  if (root.kind === "filter") {
    return root.key === target.key &&
      root.operator === target.operator &&
      root.value === target.value
      ? root.id
      : null;
  }
  for (const child of root.children) {
    const found = firstFilterLeafId(child, target);
    if (found) return found;
  }
  return null;
}

/** Selector de propiedades con búsqueda por tandas, en vez de un `<select>` gigante. */
export function makePropertyPicker(
  keys: readonly string[],
  options: { idPrefix?: string; initialKey?: string } = {}
): {
  wrapper: HTMLDivElement;
  input: HTMLInputElement;
  selectedKey(): string;
  focus(): void;
} {
  const prefix = options.idPrefix ?? "all-pages-filter";
  const wrapper = makeElement("div", "all-pages-modal-field all-pages-property-picker");
  const label = makeElement("label", undefined, translate("Propiedad"));
  const input = makeElement("input");
  input.id = `${prefix}-property`;
  input.type = "search";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.placeholder = translate("Buscar propiedades...");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-autocomplete", "list");
  input.setAttribute("aria-expanded", "false");
  label.htmlFor = input.id;
  const results = makeElement("div", "all-pages-property-picker-results");
  results.id = `${prefix}-property-results`;
  results.setAttribute("role", "listbox");
  results.hidden = true;
  const more = makeElement(
    "button",
    "font-option-btn all-pages-property-picker-more",
    translate("Mostrar más propiedades")
  );
  more.type = "button";
  input.setAttribute("aria-controls", results.id);
  wrapper.append(label, input, results);

  let selected = options.initialKey ?? "";
  const displayKey = (key: string): string => {
    const label = builtinFilterPropertyLabel(key);
    return label ? translate(label) : key;
  };
  if (selected) input.value = displayKey(selected);
  let query = "";
  let shown = ALL_PAGES_PROPERTY_RESULTS_CHUNK;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hideResults = (): void => {
    results.hidden = true;
    input.setAttribute("aria-expanded", "false");
  };

  const render = (): void => {
    const folded = fold(query.trim());
    const matches = keys.filter((key) => !folded || fold(key).includes(folded));
    results.replaceChildren();
    if (matches.length === 0) {
      results.appendChild(
        makeElement("p", "all-pages-property-picker-empty", translate("No se encontraron propiedades."))
      );
    } else {
      matches.slice(0, shown).forEach((key) => {
        const option = makeElement("button", "all-pages-property-picker-option", displayKey(key));
        option.type = "button";
        option.setAttribute("role", "option");
        // Sin esto, el mousedown sobre la opción saca el foco del input y su
        // `change` se dispara ANTES del click: se guardaba el prefijo escrito
        // y la selección completa se perdía (filtro truncado en la última
        // letra o dígito). Mismo patrón que las sugerencias de valor.
        option.addEventListener("pointerdown", (event) => event.preventDefault());
        option.addEventListener("click", () => {
          selected = key;
          input.value = displayKey(key);
          if (timer !== undefined) {
            clearTimeout(timer);
            timer = undefined;
          }
          hideResults();
          input.focus({ preventScroll: true });
        });
        results.appendChild(option);
      });
    }
    if (shown < matches.length) results.appendChild(more);
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
    // El diálogo maestro-detalle recorta los desplegables que abren hacia
    // abajo porque el panel del editor es el contenedor con scroll: se abre
    // hacia arriba cuando el espacio inferior es insuficiente.
    let scrollParent: HTMLElement | null = wrapper.parentElement;
    while (scrollParent) {
      const overflowY = getComputedStyle(scrollParent).overflowY;
      if (/(auto|scroll)/.test(overflowY)) break;
      scrollParent = scrollParent.parentElement;
    }
    const anchor = scrollParent ?? document.documentElement;
    const anchorRect = anchor.getBoundingClientRect();
    const fieldRect = input.getBoundingClientRect();
    const estimatedHeight = Math.min(260, window.innerHeight * 0.34);
    const spaceBelow = anchorRect.bottom - fieldRect.bottom;
    const spaceAbove = fieldRect.top - anchorRect.top;
    results.classList.toggle(
      "opens-upward",
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow
    );
  };

  input.addEventListener("input", () => {
    selected = "";
    query = input.value;
    shown = ALL_PAGES_PROPERTY_RESULTS_CHUNK;
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      render();
    }, 120);
  });
  input.addEventListener("focus", () => {
    // Conserva la clave elegida y selecciona el texto para poder reemplazarlo:
    // borrarla al enfocar hacía que un cambio posterior guardara solo un resto.
    input.select();
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      hideResults();
    }
  });
  wrapper.addEventListener("focusout", (event) => {
    if (wrapper.contains(event.relatedTarget as Node | null)) return;
    hideResults();
  });
  more.addEventListener("click", () => {
    shown += ALL_PAGES_PROPERTY_RESULTS_CHUNK;
    render();
    input.focus({ preventScroll: true });
  });

  return {
    wrapper,
    input,
    selectedKey: () => selected,
    focus: () => input.focus({ preventScroll: true }),
  };
}

function openPropertyFiltersDialog(): void {
  if (!host) return;
  const keySet = new Set([
    ...BUILTIN_FILTER_PROPERTIES.map((property) => property.key),
    ...currentPropertyKeys(),
    ...host.getPropertyColumns(),
  ]);
  filterTreeLeaves(host.getFilterTree()).forEach((filter) => {
    if (filter.key) keySet.add(filter.key);
  });
  const keys = [...keySet].sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
  );

  // Borrador local: nada se escribe en el host hasta «Aplicar» o «Guardar».
  let draft: AllPagesFilterNode = normalizeFilterTree(host.getFilterTree());
  let activeViewId: string | null = host.getActiveViewId();
  let editingFilterId: string | null = null;

  // Estado del host al abrir: Cancelar / clic fuera / Escape restauran la
  // vista y el filtro exactos que había (la navegación por la barra lateral
  // aplica vistas de inmediato en el host).
  const initialViewId = host.getActiveViewId();
  const initialHostTree = host.getFilterTree();
  const initialViewName =
    host.getSavedViews().find((view) => view.id === initialViewId)?.name ?? "";
  let committed = false;
  const restoreSession = (): void => {
    if (committed || !host) return;
    host.selectSavedView(initialViewId);
    host.setFilterTree(initialHostTree);
  };

  const { body, form, close } = makeModal(
    translate("Filtros"),
    undefined,
    translate("Aplicar"),
    "submit",
    restoreSession
  );
  form.classList.add("all-pages-filters-modal");

  /* ===================== Estructura maestra-detalle ===================== */
  const layout = makeElement("div", "all-pages-filters-layout");
  const sidebar = makeElement("aside", "all-pages-filters-sidebar");
  const main = makeElement("section", "all-pages-filters-main");
  layout.append(sidebar, main);
  body.appendChild(layout);

  // ---- Barra lateral: Vistas ----
  const viewsSection = makeElement("section", "all-pages-filters-side-section");
  const viewsHeading = makeElement("h3", "all-pages-filters-side-title", translate("Vistas"));
  const viewsList = makeElement("div", "all-pages-filters-side-list");
  const newViewButton = makeElement(
    "button",
    "font-option-btn all-pages-filters-side-add",
    `+ ${translate("Nueva vista")}`
  );
  newViewButton.type = "button";
  viewsSection.append(viewsHeading, viewsList, newViewButton);

  // ---- Barra lateral: Filtros guardados ----
  const filtersSection = makeElement("section", "all-pages-filters-side-section");
  const filtersHeading = makeElement(
    "h3",
    "all-pages-filters-side-title",
    translate("Filtros guardados")
  );
  const filtersList = makeElement("div", "all-pages-filters-side-list");
  const filterNameInput = makeElement("input");
  filterNameInput.type = "text";
  filterNameInput.maxLength = 80;
  filterNameInput.placeholder = translate("Nombre del filtro");
  filterNameInput.setAttribute("aria-label", translate("Nombre del filtro"));
  const saveFilterButton = makeElement(
    "button",
    "font-option-btn all-pages-filters-side-save-filter",
    translate("Guardar filtro")
  );
  saveFilterButton.type = "button";
  const filterSaveRow = makeElement("div", "all-pages-filters-filter-save");
  filterSaveRow.append(filterNameInput, saveFilterButton);
  const conflictBox = makeElement("div", "all-pages-filters-conflict");
  conflictBox.hidden = true;
  filtersSection.append(filtersHeading, filtersList, filterSaveRow, conflictBox);
  sidebar.append(viewsSection, filtersSection);

  // ---- Cabecera del editor: nombre de vista + acciones de guardado ----
  const viewsRow = makeElement("div", "all-pages-filter-views");
  const nameInput = makeElement("input");
  nameInput.id = "all-pages-filter-view-name";
  nameInput.type = "text";
  nameInput.maxLength = 80;
  nameInput.placeholder = translate("Nombre de la vista");
  nameInput.setAttribute("aria-label", translate("Nombre de la vista"));
  const saveViewButton = makeElement("button", "font-option-btn", translate("Guardar vista"));
  saveViewButton.type = "button";
  const saveAsButton = makeElement("button", "font-option-btn", translate("Guardar como nueva"));
  saveAsButton.type = "button";
  const viewState = makeElement("span", "all-pages-filter-view-state");
  const discardButton = makeElement(
    "button",
    "font-option-btn all-pages-filter-discard",
    translate("Descartar cambios")
  );
  discardButton.type = "button";
  discardButton.addEventListener("click", () => {
    draft = normalizeFilterTree(initialHostTree);
    nameInput.value = initialViewName;
    renderAll();
  });
  viewsRow.append(nameInput, saveViewButton, saveAsButton, discardButton, viewState);
  main.appendChild(viewsRow);

  const treeContainer = makeElement("div", "all-pages-filter-tree");
  main.appendChild(treeContainer);

  const activeView = (): AllPagesSavedView | undefined =>
    host?.getSavedViews().find((view) => view.id === activeViewId);

  /** Aplica el borrador al host si las regex son válidas. */
  const applyDraft = (): boolean => {
    const errors = filterTreeRegexErrors(draft);
    if (Object.keys(errors).length > 0) {
      renderTree();
      treeContainer
        .querySelector<HTMLElement>(".all-pages-filter-regex-error")
        ?.closest(".all-pages-filter-row")
        ?.querySelector("input")
        ?.focus();
      return false;
    }
    host?.setFilterTree(draft);
    return true;
  };

  const commit = (next: AllPagesFilterNode, rerender = true): void => {
    draft = next;
    if (rerender) renderTree();
    else syncSaveState();
  };

  const syncSaveState = (): void => {
    const active = activeView();
    saveViewButton.textContent = translate(active ? "Guardar cambios" : "Guardar vista");
    saveViewButton.disabled = !active && !nameInput.value.trim();
    saveAsButton.disabled = !nameInput.value.trim();
    const dirty = active
      ? !isSameFilterTree(draft, active.filter) || nameInput.value.trim() !== active.name
      : filterTreeLeaves(draft).length > 0;
    viewState.textContent = dirty ? translate("Cambios sin guardar") : "";
    discardButton.disabled = !dirty;
  };
  nameInput.addEventListener("input", syncSaveState);

  /* ===================== Listas de la barra lateral ===================== */
  const sideItem = (
    label: string,
    active: boolean,
    onOpen: () => void,
    onDelete: () => void,
    deleteLabel: string
  ): HTMLElement => {
    const item = makeElement("div", `all-pages-filters-side-item${active ? " is-active" : ""}`);
    const open = makeElement("button", "all-pages-filters-side-open", label);
    open.type = "button";
    open.title = label;
    open.addEventListener("click", onOpen);
    const remove = makeElement("button", "all-pages-filters-side-remove", "×");
    remove.type = "button";
    remove.title = deleteLabel;
    remove.setAttribute("aria-label", deleteLabel);
    remove.addEventListener("click", onDelete);
    item.append(open, remove);
    return item;
  };

  const renderSidebar = (): void => {
    if (!host) return;
    viewsList.replaceChildren();
    for (const view of host.getSavedViews()) {
      viewsList.appendChild(
        sideItem(
          view.name,
          view.id === activeViewId,
          () => loadView(view.id),
          () => {
            host?.deleteSavedView(view.id);
            if (activeViewId === view.id) {
              activeViewId = null;
              nameInput.value = "";
              draft = emptyFilterGroup();
              editingFilterId = null;
            }
            renderAll();
          },
          translate("Eliminar vista")
        )
      );
    }
    filtersList.replaceChildren();
    for (const filter of host.getSavedFilters()) {
      filtersList.appendChild(
        sideItem(
          filter.name,
          filter.id === editingFilterId,
          () => loadFilter(filter.id),
          () => {
            host?.deleteSavedFilter(filter.id);
            if (editingFilterId === filter.id) {
              editingFilterId = null;
              filterNameInput.value = "";
            }
            renderAll();
          },
          translate("Eliminar filtro")
        )
      );
    }
  };

  /* ===================== Carga de entidades ===================== */
  const loadView = (id: string | null): void => {
    const view = id ? host?.getSavedViews().find((item) => item.id === id) : undefined;
    // La selección de vista es navegación: el host resuelve referencias y
    // actualiza la tabla; el borrador se inicializa desde el árbol resultante.
    host?.selectSavedView(id);
    activeViewId = id;
    editingFilterId = null;
    filterNameInput.value = "";
    nameInput.value = view?.name ?? "";
    draft = normalizeFilterTree(host?.getFilterTree() ?? emptyFilterGroup());
    renderAll();
  };

  const loadFilter = (id: string): void => {
    const filter = host?.getSavedFilters().find((item) => item.id === id);
    if (!filter) return;
    editingFilterId = id;
    filterNameInput.value = filter.name;
    draft = normalizeFilterTree(filter.filter);
    renderAll();
  };

  newViewButton.addEventListener("click", () => loadView(null));

  /* ===================== Guardar filtro (con conflicto compartido) ===================== */
  const hideConflict = (): void => {
    conflictBox.hidden = true;
    conflictBox.replaceChildren();
  };

  const performSaveFilter = (mode: "all" | "current"): void => {
    if (!host) return;
    const name = filterNameInput.value.trim();
    if (!name) {
      filterNameInput.focus();
      return;
    }
    if (mode === "current" && editingFilterId) {
      // El filtro compartido no se modifica: el árbol editado se copia como
      // condiciones de la vista activa. Se conserva el estado de edición por si
      // la persona quiere, en un segundo guardado, actualizarlo para todas.
      host.copyFilterIntoActiveViewOnly(editingFilterId, draft);
    } else {
      const saved = host.upsertSavedFilter(name, draft, editingFilterId ?? undefined);
      editingFilterId = saved.id;
      filterNameInput.value = saved.name;
    }
    hideConflict();
    renderAll();
  };

  saveFilterButton.addEventListener("click", () => {
    if (!host) return;
    const name = filterNameInput.value.trim();
    if (!name) {
      filterNameInput.focus();
      return;
    }
    if (editingFilterId) {
      const usedByViews = host
        .getSavedViews()
        .filter((view) => view.filterIds.includes(editingFilterId as string)).length;
      if (usedByViews >= 2) {
        // El filtro lo comparten varias vistas: preguntar el alcance del cambio.
        conflictBox.replaceChildren();
        const message = makeElement(
          "p",
          "all-pages-filters-conflict-text",
          translate("Este filtro lo usan varias vistas. ¿Aplicar los cambios a todas o solo a la vista actual?")
        );
        const actions = makeElement("div", "all-pages-filters-conflict-actions");
        const allButton = makeElement(
          "button",
          "font-option-btn btn-primary",
          translate("Para todas las vistas")
        );
        allButton.type = "button";
        const currentButton = makeElement(
          "button",
          "font-option-btn",
          translate("Solo esta vista")
        );
        currentButton.type = "button";
        const cancelButton = makeElement("button", "font-option-btn", translate("Cancelar"));
        cancelButton.type = "button";
        allButton.addEventListener("click", () => performSaveFilter("all"));
        currentButton.addEventListener("click", () => performSaveFilter("current"));
        cancelButton.addEventListener("click", hideConflict);
        actions.append(allButton, currentButton, cancelButton);
        conflictBox.append(message, actions);
        conflictBox.hidden = false;
        return;
      }
    }
    performSaveFilter("all");
  });

  /* ===================== Operaciones de árbol ===================== */
  const findParentGroup = (
    root: AllPagesFilterNode,
    childId: string
  ): Extract<AllPagesFilterNode, { kind: "group" }> | null => {
    if (root.kind !== "group") return null;
    if (root.children.some((child) => child.id === childId)) return root;
    for (const child of root.children) {
      if (child.kind === "group") {
        const found = findParentGroup(child, childId);
        if (found) return found;
      }
    }
    return null;
  };

  const regenerateIds = (node: AllPagesFilterNode): AllPagesFilterNode => {
    const copy: AllPagesFilterNode = JSON.parse(JSON.stringify(node)) as AllPagesFilterNode;
    copy.id = createFilterId();
    if (copy.kind === "group") copy.children = copy.children.map(regenerateIds);
    return copy;
  };

  const duplicateNode = (root: AllPagesFilterNode, id: string): AllPagesFilterNode => {
    const parent = findParentGroup(root, id);
    if (!parent) return root;
    const index = parent.children.findIndex((child) => child.id === id);
    if (index < 0) return root;
    const copy = regenerateIds(parent.children[index]);
    const children = [
      ...parent.children.slice(0, index + 1),
      copy,
      ...parent.children.slice(index + 1),
    ];
    return updateFilterTree(root, parent.id, (node) =>
      node.kind === "group" ? { ...node, children } : node
    );
  };

  const moveNode = (
    root: AllPagesFilterNode,
    id: string,
    direction: -1 | 1
  ): AllPagesFilterNode => {
    const parent = findParentGroup(root, id);
    if (!parent) return root;
    const index = parent.children.findIndex((child) => child.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= parent.children.length) return root;
    const children = [...parent.children];
    const [item] = children.splice(index, 1);
    children.splice(target, 0, item);
    return updateFilterTree(root, parent.id, (node) =>
      node.kind === "group" ? { ...node, children } : node
    );
  };

  const nodeActionButton = (label: string, glyph: string): HTMLButtonElement => {
    const button = makeElement("button", "font-option-btn all-pages-filter-node-action", glyph);
    button.type = "button";
    button.title = label;
    button.setAttribute("aria-label", label);
    return button;
  };

  const renderRow = (
    leaf: AllPagesFilterNode & { kind: "filter" },
    index: number,
    depth: number
  ): HTMLElement => {
    const row = makeElement("div", "all-pages-filter-row");
    const prefix = depth === 0 && index === 0 ? "all-pages-filter" : `all-pages-filter-${leaf.id}`;
    const picker = makePropertyPicker(keys, { idPrefix: prefix, initialKey: leaf.key });
    const operator = makeLabeledSelect(
      `${prefix}-operator`,
      translate("Operador"),
      (Object.keys(OPERATOR_LABELS) as AllPagesPropertyFilterOperator[]).map((operatorId) => ({
        value: operatorId,
        label: operatorLabel(operatorId),
      }))
    );
    operator.select.value = leaf.operator;
    operator.wrapper.classList.add("all-pages-filter-operator-field");
    const valueWrapper = makeElement(
      "div",
      "all-pages-modal-field all-pages-filter-value-field"
    );
    const valueInput = makeElement("input");
    valueInput.id = `${prefix}-value`;
    valueInput.type = "text";
    valueInput.value = leaf.value;
    valueInput.setAttribute("aria-label", translate("Valor"));
    const valueLabel = makeElement("label", "all-pages-filter-value-label", translate("Valor"));
    valueLabel.htmlFor = valueInput.id;
    valueWrapper.append(valueLabel, valueInput);

    const actions = makeElement("div", "all-pages-filter-row-actions");
    const up = nodeActionButton(translate("Mover arriba"), "↑");
    const down = nodeActionButton(translate("Mover abajo"), "↓");
    const duplicate = nodeActionButton(translate("Duplicar condición"), "⧉");
    const remove = nodeActionButton(translate("Quitar filtro"), "×");
    actions.append(up, down, duplicate, remove);
    row.append(picker.wrapper, operator.wrapper, valueWrapper, actions);
    migrateSelect(operator.select);

    const regexCompilation =
      leaf.operator === "matches" && leaf.value.trim()
        ? compileFilterRegex(leaf.value)
        : null;
    if (regexCompilation && !regexCompilation.ok) {
      valueWrapper.classList.add("has-error");
      const message =
        regexCompilation.code === "too-long"
          ? translate("La expresión regular es demasiado larga.")
          : translate("La expresión regular no es válida.");
      const error = makeElement("p", "all-pages-filter-regex-error", message);
      error.setAttribute("role", "alert");
      valueWrapper.appendChild(error);
    }

    const patch = (changes: Record<string, unknown>, rerender = false): void => {
      commit(
        updateFilterTree(draft, leaf.id, (node) =>
          node.kind === "filter" ? { ...node, ...changes } : node
        ),
        rerender
      );
    };
    const syncValue = (): void => {
      const needsValue =
        operator.select.value !== "is-empty" && operator.select.value !== "is-not-empty";
      valueWrapper.hidden = !needsValue;
    };
    syncValue();
    picker.input.addEventListener("change", () =>
      patch({ key: picker.selectedKey() || picker.input.value.trim() })
    );
    operator.select.addEventListener("change", () => {
      syncValue();
      patch({ operator: operator.select.value }, true);
    });
    valueInput.addEventListener("change", () => patch({ value: valueInput.value }, true));
    up.addEventListener("click", () => commit(moveNode(draft, leaf.id, -1)));
    down.addEventListener("click", () => commit(moveNode(draft, leaf.id, 1)));
    duplicate.addEventListener("click", () => commit(duplicateNode(draft, leaf.id)));
    remove.addEventListener("click", () => commit(removeFilterNode(draft, leaf.id)));
    return row;
  };

  const renderGroup = (
    container: HTMLElement,
    group: AllPagesFilterNode & { kind: "group" },
    depth: number
  ): void => {
    const groupEl = makeElement(
      "div",
      `all-pages-filter-group${depth > 0 ? " is-nested" : ""}`
    );
    const header = makeElement("div", "all-pages-filter-group-header");
    const logic = makeLabeledSelect(
      depth === 0 ? "all-pages-filter-logic" : `all-pages-filter-logic-${group.id}`,
      translate("Coincidir condiciones"),
      [
        { value: "and", label: translate("Todas las condiciones (and)") },
        { value: "or", label: translate("Cualquiera de las condiciones (or)") },
      ]
    );
    logic.select.value = group.logic;
    header.appendChild(logic.wrapper);
    if (depth > 0) {
      const removeGroup = nodeActionButton(translate("Quitar grupo"), "×");
      removeGroup.addEventListener("click", () => {
        commit(removeFilterNode(draft, group.id));
      });
      header.appendChild(removeGroup);
    }
    groupEl.appendChild(header);
    migrateSelect(logic.select);
    logic.select.addEventListener("change", () => {
      const logicValue = logic.select.value === "or" ? "or" : "and";
      commit(
        updateFilterTree(draft, group.id, (node) =>
          node.kind === "group" ? { ...node, logic: logicValue } : node
        )
      );
    });

    let index = 0;
    for (const child of group.children) {
      if (child.kind === "filter") {
        groupEl.appendChild(renderRow(child, index, depth));
        index += 1;
      } else {
        renderGroup(groupEl, child, depth + 1);
      }
    }

    const actions = makeElement("div", "all-pages-filter-group-actions");
    const addFilter = makeElement("button", "font-option-btn", `+ ${translate("Añadir filtro")}`);
    addFilter.type = "button";
    addFilter.addEventListener("click", () => {
      commit(
        appendToFilterGroup(draft, group.id, {
          kind: "filter",
          id: createFilterId(),
          key: "",
          operator: "equals",
          value: "",
        })
      );
    });
    const addGroup = makeElement(
      "button",
      "font-option-btn",
      `+ ${translate("Añadir grupo de filtros")}`
    );
    addGroup.type = "button";
    addGroup.addEventListener("click", () => {
      commit(appendToFilterGroup(draft, group.id, emptyFilterGroup("or")));
    });
    actions.append(addFilter, addGroup);
    groupEl.appendChild(actions);
    container.appendChild(groupEl);
  };

  const renderTree = (): void => {
    treeContainer.replaceChildren();
    if (keys.length === 0) {
      treeContainer.appendChild(
        makeElement(
          "p",
          "all-pages-modal-description",
          translate("No hay propiedades YAML en esta bóveda.")
        )
      );
    } else if (draft.kind === "group") {
      renderGroup(treeContainer, draft, 0);
      const clear = makeElement(
        "button",
        "font-option-btn all-pages-filter-clear",
        translate("Limpiar filtros")
      );
      clear.type = "button";
      clear.addEventListener("click", () => {
        commit(emptyFilterGroup());
      });
      treeContainer.appendChild(clear);
    }
    syncSaveState();
  };

  const renderAll = (): void => {
    renderSidebar();
    renderTree();
  };

  /* ===================== Guardar vista ===================== */
  const persistView = (asNew: boolean): void => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.setTimeout(() => {
      if (!applyDraft()) return;
      const name = nameInput.value.trim();
      const active = activeView();
      if (!name && !active) {
        nameInput.focus();
        return;
      }
      if (asNew) {
        host?.saveNewView(name || active?.name || "");
      } else {
        host?.saveCurrentView(name || active?.name || "");
      }
      activeViewId = host?.getActiveViewId() ?? null;
      nameInput.value =
        host?.getSavedViews().find((view) => view.id === activeViewId)?.name ?? name;
      renderAll();
    }, 0);
  };
  saveViewButton.addEventListener("click", () => persistView(false));
  saveAsButton.addEventListener("click", () => persistView(true));

  // «Aplicar» (submit): valida regex, escribe el borrador y cierra.
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (applyDraft()) {
      committed = true;
      close();
    }
  });

  const activeAtOpen = activeView();
  if (activeAtOpen) nameInput.value = activeAtOpen.name;
  renderAll();
}

function openAddPropertyColumnDialog(): void {
  if (!host) return;
  const activeColumns = new Set(host.getPropertyColumns());
  const existingKeys = currentPropertyKeys()
    .filter((key) => !activeColumns.has(key));
  const { form, body, error, close } = makeModal(
    translate("Añadir propiedad"),
    translate("Busca una propiedad o escribe un nombre nuevo.")
  );

  const field = makeElement("div", "all-pages-modal-field");
  const label = makeElement("label", undefined, translate("Nombre de la propiedad"));
  const input = makeElement("input");
  input.id = "all-pages-new-property-name";
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.maxLength = 120;
  input.placeholder = translate("Buscar o crear propiedad");
  input.setAttribute("aria-label", translate("Nombre de la propiedad"));
  label.htmlFor = input.id;
  const suggestions = makeElement("div", "all-pages-property-suggestions");
  suggestions.id = "all-pages-property-suggestions";
  suggestions.hidden = true;
  input.setAttribute("aria-controls", suggestions.id);
  input.setAttribute("aria-expanded", "false");
  field.append(label, input, suggestions);
  body.appendChild(field);

  const renderSuggestions = (): void => {
    const query = input.value.trim().toLocaleLowerCase();
    const matches = query
      ? existingKeys
        .filter((key) => key.toLocaleLowerCase().includes(query))
        .slice(0, 8)
      : [];
    suggestions.replaceChildren();
    matches.forEach((key) => {
      const option = makeElement("button", "all-pages-property-suggestion", key);
      option.type = "button";
      option.addEventListener("click", () => {
        input.value = key;
        suggestions.replaceChildren();
        suggestions.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.focus({ preventScroll: true });
      });
      suggestions.appendChild(option);
    });
    suggestions.hidden = matches.length === 0;
    input.setAttribute("aria-expanded", String(matches.length > 0));
  };
  input.addEventListener("input", renderSuggestions);

  const typeControl = makeLabeledSelect("all-pages-new-property-type", translate("Tipo"), [
    { value: "text", label: translate("Texto") },
    { value: "checklist", label: translate("Checklist (sí/no)") },
  ]);
  body.appendChild(typeControl.wrapper);
  migrateSelect(typeControl.select);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    error.hidden = true;
    const key = input.value.trim();
    if (!key || /[\r\n]/.test(key)) {
      error.textContent = translate("Escribe un nombre de propiedad válido.");
      error.hidden = false;
      input.focus({ preventScroll: true });
      return;
    }
    const type: AllPagesPropertyType =
      typeControl.select.value === "checklist" ? "checklist" : "text";
    if (!host?.addPropertyColumn(key, type)) {
      error.textContent = translate("Esta propiedad ya está en la tabla.");
      error.hidden = false;
      input.focus({ preventScroll: true });
      return;
    }
    close();
  });

  input.focus({ preventScroll: true });
}

function createPropertyCellButton(
  page: PageData,
  key: string,
  value: string | undefined
): HTMLButtonElement {
  const button = makeElement(
    "button",
    `all-pages-property-cell-button${value ? "" : " is-empty"}`,
    value || ""
  );
  button.type = "button";
  button.title = `${translate("Editar valor")}: ${key}`;
  button.setAttribute("aria-label", `${key}: ${value || translate("Editar valor")}`);
  button.addEventListener("click", () => {
    if (!host) return;
    const expectedFrontmatter = [...(page.frontmatter || [])];
    const initialValue = pagePropertyValue(page, key);
    const input = makeElement("input", "all-pages-property-cell-input");
    input.type = "text";
    input.value = initialValue || "";
    input.setAttribute("aria-label", `${translate("Editar valor")}: ${key}`);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    const suggestions = makeElement("div", "all-pages-property-value-suggestions");
    suggestions.id = "all-pages-property-value-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.hidden = true;
    const cell = button.closest("td");
    if (!cell) return;
    cell.replaceChildren(input, suggestions);

    const availableValues = [...new Set(
      host.getPages()
        .filter((candidate) => candidate.id !== page.id)
        .map((candidate) => pagePropertyValue(candidate, key))
        .filter((value): value is string => Boolean(value?.trim()))
    )];
    let matchingValues: string[] = [];
    let activeSuggestion = -1;
    const closeSuggestions = (): void => {
      suggestions.hidden = true;
      suggestions.classList.remove("opens-upward");
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      activeSuggestion = -1;
    };
    const positionSuggestions = (): void => {
      const container = cell.closest<HTMLElement>(".table-view-container");
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const suggestionsRect = suggestions.getBoundingClientRect();
      const spaceBelow = containerRect.bottom - inputRect.bottom;
      const spaceAbove = inputRect.top - containerRect.top;
      suggestions.classList.toggle(
        "opens-upward",
        suggestionsRect.height > spaceBelow && spaceAbove > spaceBelow
      );
    };
    const selectSuggestion = (value: string): void => {
      input.value = value;
      closeSuggestions();
      input.focus({ preventScroll: true });
    };
    const renderSuggestions = (query: string): void => {
      const normalizedQuery = query.trim().toLocaleLowerCase();
      matchingValues = availableValues
        .filter((value) => !normalizedQuery ||
          value.toLocaleLowerCase().includes(normalizedQuery))
        .slice(0, 8);
      suggestions.replaceChildren();
      input.removeAttribute("aria-activedescendant");
      matchingValues.forEach((value, index) => {
        const option = makeElement("button", "all-pages-property-value-suggestion", value);
        option.id = `all-pages-property-value-suggestion-${index}`;
        option.type = "button";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.addEventListener("pointerdown", (event) => event.preventDefault());
        option.addEventListener("click", () => selectSuggestion(value));
        suggestions.appendChild(option);
      });
      suggestions.hidden = matchingValues.length === 0;
      input.setAttribute("aria-expanded", String(matchingValues.length > 0));
      activeSuggestion = -1;
      if (matchingValues.length > 0) positionSuggestions();
      else suggestions.classList.remove("opens-upward");
    };
    input.setAttribute("aria-controls", suggestions.id);
    input.addEventListener("input", () => renderSuggestions(input.value));
    let finished = false;
    let saving = false;

    const restoreButton = (): void => {
      const currentPage = host?.getPages().find((item) => item.id === page.id) || page;
      cell.replaceChildren(
        createPropertyCellButton(currentPage, key, pagePropertyValue(currentPage, key))
      );
    };
    const cancel = (): void => {
      if (finished || saving) return;
      finished = true;
      restoreButton();
    };
    const commit = async (): Promise<void> => {
      if (finished || saving) return;
      const nextValue = input.value;
      if (nextValue === (initialValue || "") ||
        (!nextValue.trim() && initialValue === undefined)) {
        finished = true;
        restoreButton();
        return;
      }

      saving = true;
      input.disabled = true;
      try {
        const nextFrontmatter = updateAllPagesYamlProperty(
          expectedFrontmatter,
          key,
          nextValue
        );
        await host!.savePageFrontmatter(page.id, expectedFrontmatter, nextFrontmatter);
        finished = true;
        host?.refreshAllPagesView();
      } catch (saveError) {
        saving = false;
        input.disabled = false;
        input.setAttribute("aria-invalid", "true");
        host?.notify(
          saveError instanceof Error
            ? saveError.message
            : translate("No se pudieron guardar las propiedades YAML.")
        );
        input.focus({ preventScroll: true });
      }
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (!suggestions.hidden && activeSuggestion >= 0) {
          selectSuggestion(matchingValues[activeSuggestion]);
        } else {
          input.blur();
        }
      } else if (
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        !suggestions.hidden
      ) {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        if (activeSuggestion < 0) {
          activeSuggestion = direction > 0 ? 0 : matchingValues.length - 1;
        } else {
          activeSuggestion = (activeSuggestion + direction + matchingValues.length) %
            matchingValues.length;
        }
        suggestions.querySelectorAll<HTMLButtonElement>('[role="option"]')
          .forEach((option, index) => {
            const active = index === activeSuggestion;
            option.setAttribute("aria-selected", String(active));
            option.classList.toggle("is-active", active);
          });
        input.setAttribute(
          "aria-activedescendant",
          `all-pages-property-value-suggestion-${activeSuggestion}`
        );
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    });
    input.addEventListener("blur", () => {
      closeSuggestions();
      void commit();
    });
    input.focus({ preventScroll: true });
    input.select();
    renderSuggestions("");
  });
  return button;
}

export function createAllPagesPropertyCell(
  page: PageData,
  key: string,
  type: AllPagesPropertyType = "text"
): HTMLTableCellElement {
  const cell = makeElement("td", "all-pages-property-cell");
  if (type === "checklist") {
    cell.classList.add("is-checklist");
    cell.appendChild(createChecklistCell(page, key));
  } else {
    cell.appendChild(createPropertyCellButton(page, key, pagePropertyValue(page, key)));
  }
  return cell;
}

const CHECKLIST_TRUE_VALUES = new Set(["yes", "true", "1", "x", "si", "sí"]);

function isChecklistChecked(value: string | undefined): boolean {
  return CHECKLIST_TRUE_VALUES.has((value || "").trim().toLowerCase());
}

/** Casilla para propiedades checklist: escribe `yes` o `no` en el YAML. */
function createChecklistCell(page: PageData, key: string): HTMLLabelElement {
  const label = makeElement("label", "all-pages-property-checklist");
  const input = makeElement("input");
  input.type = "checkbox";
  input.checked = isChecklistChecked(pagePropertyValue(page, key));
  input.setAttribute("aria-label", `${key}: ${input.checked ? "yes" : "no"}`);
  input.addEventListener("change", () => {
    void (async () => {
      const current = host?.getPages().find((item) => item.id === page.id) || page;
      const expected = [...(current.frontmatter || [])];
      const next = updateAllPagesYamlProperty(expected, key, input.checked ? "yes" : "no");
      input.disabled = true;
      try {
        await host!.savePageFrontmatter(page.id, expected, next);
        host?.refreshAllPagesView();
      } catch (error) {
        input.checked = !input.checked;
        host?.notify(
          error instanceof Error
            ? error.message
            : translate("No se pudieron guardar las propiedades YAML.")
        );
      } finally {
        input.disabled = false;
      }
    })();
  });
  label.appendChild(input);
  return label;
}

export function configureAllPagesPropertiesUi(nextHost: AllPagesPropertiesUiHost): void {
  host = nextHost;
  propertyIndex.reset();
}

export function renderAllPagesPropertyControls(): void {
  if (!host) return;
  const button = document.getElementById(
    "all-pages-property-filter-button"
  ) as HTMLButtonElement | null;
  const chips = document.getElementById("all-pages-property-filter-chips");
  const leaves = filterTreeLeaves(host.getFilterTree());
  if (button) {
    const count = button.querySelector<HTMLElement>(".all-pages-property-filter-count");
    if (count) count.textContent = leaves.length ? String(leaves.length) : "";
    button.classList.toggle("has-filters", leaves.length > 0);
    button.setAttribute("aria-label", `${translate("Filtrar por propiedades")}: ${leaves.length}`);
    button.title = translate("Filtrar por propiedades");
  }
  const addColumnButton = document.getElementById(
    "all-pages-add-column"
  ) as HTMLButtonElement | null;
  if (addColumnButton) {
    addColumnButton.textContent = "+";
    addColumnButton.title = translate("Añadir propiedad");
    addColumnButton.setAttribute("aria-label", translate("Añadir propiedad"));
  }
  if (!chips) return;
  chips.hidden = leaves.length === 0;
  chips.replaceChildren();
  leaves.forEach((filter) => {
    const chip = makeElement("div", "all-pages-property-filter-chip");
    chip.appendChild(
      makeElement("span", "all-pages-property-filter-chip-label", filterSummary(filter))
    );
    const remove = makeElement("button", "all-pages-property-filter-chip-remove", "×");
    remove.type = "button";
    remove.title = translate("Quitar filtro");
    remove.setAttribute("aria-label", `${translate("Quitar filtro")}: ${filter.key}`);
    remove.addEventListener("click", () => {
      if (!host) return;
      const id = firstFilterLeafId(host.getFilterTree(), filter);
      if (!id) return;
      host.setFilterTree(removeFilterNode(host.getFilterTree(), id));
    });
    chip.appendChild(remove);
    chips.appendChild(chip);
  });
}

document.getElementById("all-pages-property-filter-button")?.addEventListener(
  "click",
  openPropertyFiltersDialog
);
document.getElementById("all-pages-add-column")?.addEventListener(
  "click",
  openAddPropertyColumnDialog
);
