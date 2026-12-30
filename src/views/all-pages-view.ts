import { statusIcon } from "../ui/status-icons";
import type { PageData, ViewType } from "../types";
import { migrateSelect, syncCustomSelect } from "./custom-select";
import { currentLanguage, translate } from "../i18n";
import { createPageIcon } from "./page-icon";
import { isDailyTemplatePage } from "../editor/daily-template";
import { movePageBelow, sortPagesForExport, swapPage } from "../services/page-export";
import { isTemplatePage } from "./templates";
import {
  filterAllPages,
  formatPageDate,
  nextAllPagesSort,
  nextPropertySort,
  pageUpdatedMs,
  parseAllPagesSort,
  sortAllPagesMulti,
  ALL_PAGES_PROPERTY_SORT_PREFIX,
  type AllPagesSort,
  type AllPagesSortKey,
} from "./all-pages";
import {
  allPagesPropertyColumnId,
  allPagesPropertyKeyFromColumnId,
  reorderAllPagesColumns,
  reorderAllPagesPropertyColumns,
} from "./all-pages-view-config";
import {
  ALL_PAGES_COLUMNS,
  ALL_PAGES_COLUMN_IDS,
  ALL_PAGES_PROPERTY_MIN_WIDTH,
  ALL_PAGES_TITLE_FIT_MIN,
  persistAllPagesViewConfig,
  readAllPagesViewConfig,
  setAllPagesColumnVisibility,
  type AllPagesColumnId,
  type AllPagesViewConfig,
} from "./all-pages-view-config";
import {
  allPagesPropertyKeys,
  countFilterLeaves,
  createFilterId,
  emptyFilterGroup,
  filterTreeLeaves,
  matchesFilterTree,
  normalizeFilterTree,
  pagePropertyValue,
  propertiesForNewPageFromFilters,
  pruneFilterDrafts,
  updateAllPagesYamlProperty,
} from "./all-pages-properties";
import {
  createAllPagesPropertyCell,
  configureAllPagesPropertiesUi,
  makeModal,
  makePropertyPicker,
  renderAllPagesPropertyControls,
} from "./all-pages-properties-ui";
import {
  createSavedFilter,
  removeSavedFilterCascade,
  resolveViewFilterTree,
} from "./all-pages-filter-library";
import {
  prunePageSelection,
  setVisiblePageSelection,
  togglePageSelection,
} from "./all-pages-selection";
import { incomingLinksByTitle, outgoingLinkTitles, pageTags } from "./page-links";

/** Funciones de desktop.ts que la tabla «Todas las páginas» necesita. */
export interface AllPagesHost {
  getPages(): PageData[];
  getVersionView(): import("../store/vault").VaultVersionView;
  deletePage(id: string): boolean;
  getView(): ViewType;
  getPage(): PageData;
  loadPage(title: string): Promise<void>;
  pageDisplayTitle(page: PageData): string;
  flashcardPageCreatedMs(page: PageData | undefined): number | null;
  fillFlashcardPagesCreatedTimes(titles: string[]): Promise<boolean>;
  renderFlashcardPagesFilter(scanVault?: boolean): void;
  renderSidebar(): void;
  showSidebarContextMenu(x: number, y: number, pageId: string, pageTitle: string): void;
  confirmAction(message: string, acceptLabel: string): Promise<boolean>;
  savePageFrontmatter(
    pageId: string,
    expectedFrontmatter: string[],
    nextFrontmatter: string[]
  ): Promise<void>;
  notify(message: string): void;
  /** Exporta la nota como texto plano (diálogo nativo en Tauri). */
  exportPageAsText(page: PageData): Promise<void>;
  /** Exporta varias notas como un único .txt combinado, con progreso de precarga. */
  exportPagesAsText(
    pages: PageData[],
    onProgress?: (done: number, total: number) => void
  ): Promise<void>;
  /** Crea una nota nueva (título único) con las propiedades indicadas. */
  createPage(
    title: string,
    properties: ReadonlyArray<{ key: string; value: string }>
  ): Promise<PageData>;
  scaledFontSize(px: number): string;
}

let host!: AllPagesHost;

/** Notas de la vista: solo las de `pages/` (Diarios, Bibliografía y
 * plantillas tienen su propia sección), y nunca un diario ni la plantilla del diario. */
function visiblePages(): PageData[] {
  return host.getPages().filter((page) => {
    if (page.isJournal || isDailyTemplatePage(page)) return false;
    const normalized = (page.path || "").replace(/\\/g, "/");
    return /(^|\/)pages\//.test(normalized);
  });
}

/** Notas marcadas con la casilla de selección múltiple (persiste entre renders). */
let selectedPageIds = new Set<string>();
/** Ids de las filas visibles en el último render (checkbox de cabecera). */
let visiblePageIds: string[] = [];

/** Selector de vista de filtros de la toolbar. */
const allPagesViewSwitcher = document.getElementById(
  "all-pages-view-switcher"
) as HTMLSelectElement | null;

/** Refleja la vista activa y las guardadas en el selector de la toolbar. */
function renderAllPagesViewSwitcher(): void {
  if (!allPagesViewSwitcher) return;
  allPagesViewSwitcher.replaceChildren();
  const all = document.createElement("option");
  all.value = "";
  all.textContent = translate("Todas las notas");
  allPagesViewSwitcher.appendChild(all);
  for (const view of allPagesViewConfig.savedViews) {
    const option = document.createElement("option");
    option.value = view.id;
    option.textContent = view.name;
    allPagesViewSwitcher.appendChild(option);
  }
  allPagesViewSwitcher.value = allPagesViewConfig.activeViewId ?? "";
  syncCustomSelect(allPagesViewSwitcher);
}

/** Aplica una vista guardada (o vuelve a la vista sin filtros). */
function selectAllPagesSavedView(id: string | null): void {
  const saved = id
    ? allPagesViewConfig.savedViews.find((view) => view.id === id) ?? null
    : null;
  allPagesViewConfig.activeViewId = saved?.id ?? null;
  allPagesViewConfig.filterTree = saved
    ? resolveViewFilterTree(saved, allPagesViewConfig.savedFilters)
    : emptyFilterGroup();
  persistAllPagesViewConfig(allPagesViewConfig);
  allPagesCurrentPage = 1;
  renderAllPagesView();
}

if (allPagesViewSwitcher) {
  migrateSelect(allPagesViewSwitcher);
  allPagesViewSwitcher.addEventListener("change", () => {
    selectAllPagesSavedView(allPagesViewSwitcher.value || null);
  });
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Botón de acción de la tabla con icono SVG tokenizado (nunca emoji). */
function createTableActionButton(
  label: string,
  className: string,
  paths: readonly string[]
): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `btn-table-action ${className}`;
  button.title = translate(label);
  button.setAttribute("aria-label", translate(label));
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  for (const d of paths) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", d);
    svg.appendChild(path);
  }
  button.appendChild(svg);
  return button;
}

export function configureAllPagesView(nextHost: AllPagesHost): void {
  host = nextHost;
  configureAllPagesPropertiesUi({
    getPages: nextHost.getPages,
    getVersionView: nextHost.getVersionView,
    getPropertyColumns: () => allPagesViewConfig.propertyColumns,
    addPropertyColumn: (rawKey, type) => {
      const key = rawKey.trim();
      if (!key || /[\r\n]/.test(key) ||
        allPagesViewConfig.propertyColumns.includes(key)) return false;
      const id = allPagesPropertyColumnId(key);
      allPagesViewConfig.propertyColumns.push(key);
      allPagesViewConfig.propertyTypes[key] = type;
      allPagesColumnWidths[id] = 180;
      allPagesViewConfig.widths = allPagesColumnWidths;
      const order = allPagesViewConfig.columnOrder;
      const insertionIndex = order.indexOf("updated");
      order.splice(insertionIndex < 0 ? order.length : insertionIndex, 0, id);
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesColumnVisibilityMenu();
      renderAllPagesView();
      return true;
    },
    removePropertyColumn: (key) => {
      removeAllPagesPropertyColumn(key);
    },
    refreshAllPagesView: renderAllPagesView,
    getFilterTree: () => allPagesViewConfig.filterTree,
    setFilterTree: (tree) => {
      allPagesViewConfig.filterTree = normalizeFilterTree(tree);
      // La vista activa se conserva: editarla y volver a guardar es el flujo
      // normal (antes cualquier retoque la deseleccionaba y se perdía).
      persistAllPagesViewConfig(allPagesViewConfig);
      allPagesCurrentPage = 1;
      renderAllPagesView();
    },
    getSavedViews: () => allPagesViewConfig.savedViews,
    getActiveViewId: () => allPagesViewConfig.activeViewId,
    selectSavedView: (id) => {
      const saved = id
        ? allPagesViewConfig.savedViews.find((view) => view.id === id) ?? null
        : null;
      allPagesViewConfig.activeViewId = saved?.id ?? null;
      // «Todas las notas» vuelve a la vista sin filtros. Las referencias a
      // filtros guardados se resuelven en el árbol efectivo.
      allPagesViewConfig.filterTree = saved
        ? resolveViewFilterTree(saved, allPagesViewConfig.savedFilters)
        : emptyFilterGroup();
      persistAllPagesViewConfig(allPagesViewConfig);
      allPagesCurrentPage = 1;
      renderAllPagesView();
    },
    saveCurrentView: (name) => {
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) return;
      const filter = normalizeFilterTree(pruneFilterDrafts(allPagesViewConfig.filterTree));
      // Guardar sobre la vista activa (o una con el mismo nombre) la ACTUALIZA;
      // antes cada guardado creaba un duplicado y no había forma de editarla.
      const target =
        (allPagesViewConfig.activeViewId
          ? allPagesViewConfig.savedViews.find(
              (view) => view.id === allPagesViewConfig.activeViewId
            )
          : undefined) ??
        allPagesViewConfig.savedViews.find(
          (view) => view.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase()
        );
      if (target) {
        target.name = trimmed;
        target.filter = filter;
        allPagesViewConfig.activeViewId = target.id;
      } else {
        const view = { id: createFilterId(), name: trimmed, filter, filterIds: [] };
        allPagesViewConfig.savedViews = [...allPagesViewConfig.savedViews, view];
        allPagesViewConfig.activeViewId = view.id;
      }
      allPagesViewConfig.filterTree = filter;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    },
    deleteSavedView: (id) => {
      allPagesViewConfig.savedViews = allPagesViewConfig.savedViews.filter(
        (view) => view.id !== id
      );
      if (allPagesViewConfig.activeViewId === id) allPagesViewConfig.activeViewId = null;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    },
    saveNewView: (name) => {
      const trimmed = name.trim().slice(0, 80);
      if (!trimmed) return;
      const filter = normalizeFilterTree(pruneFilterDrafts(allPagesViewConfig.filterTree));
      const view = { id: createFilterId(), name: trimmed, filter, filterIds: [] as string[] };
      allPagesViewConfig.savedViews = [...allPagesViewConfig.savedViews, view];
      allPagesViewConfig.activeViewId = view.id;
      allPagesViewConfig.filterTree = filter;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    },
    getSavedFilters: () => allPagesViewConfig.savedFilters,
    upsertSavedFilter: (name, tree, id) => {
      const trimmed = name.trim().slice(0, 80);
      const filterTree = normalizeFilterTree(pruneFilterDrafts(tree));
      const existing = id
        ? allPagesViewConfig.savedFilters.find((filter) => filter.id === id)
        : undefined;
      if (existing) {
        if (trimmed) existing.name = trimmed;
        existing.filter = filterTree;
        persistAllPagesViewConfig(allPagesViewConfig);
        renderAllPagesView();
        return existing;
      }
      const created = createSavedFilter(trimmed, filterTree);
      allPagesViewConfig.savedFilters = [...allPagesViewConfig.savedFilters, created];
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
      return created;
    },
    deleteSavedFilter: (id) => {
      const result = removeSavedFilterCascade(
        allPagesViewConfig.savedFilters,
        allPagesViewConfig.savedViews,
        id
      );
      allPagesViewConfig.savedFilters = result.filters;
      allPagesViewConfig.savedViews = result.views;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    },
    copyFilterIntoActiveViewOnly: (filterId, editedTree) => {
      const view = allPagesViewConfig.savedViews.find(
        (item) => item.id === allPagesViewConfig.activeViewId
      );
      if (!view) return;
      view.filterIds = view.filterIds.filter((ref) => ref !== filterId);
      const own = normalizeFilterTree(view.filter);
      const subtree = normalizeFilterTree(editedTree);
      view.filter =
        own.kind === "group"
          ? { ...own, children: [...own.children, subtree] }
          : {
              kind: "group",
              id: createFilterId(),
              logic: "and" as const,
              children: [own, subtree],
            };
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    },
    savePageFrontmatter: nextHost.savePageFrontmatter,
    notify: nextHost.notify,
  });
  renderAllPagesPropertyControls();
}

export function resetAllPagesPage(): void {
  allPagesCurrentPage = 1;
}

document.getElementById("all-pages-prev")?.addEventListener("click", () => {
  if (allPagesCurrentPage > 1) {
    allPagesCurrentPage--;
    renderAllPagesView();
  }
});

document.getElementById("all-pages-next")?.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(allPagesFiltered.length / ALL_PAGES_PER_PAGE));
  if (allPagesCurrentPage < totalPages) {
    allPagesCurrentPage++;
    renderAllPagesView();
  }
});

const allPagesSearchInput = document.getElementById(
  "all-pages-search"
) as HTMLInputElement | null;
allPagesSearchInput?.addEventListener("input", () => {
  if (allPagesSearchTimer !== null) window.clearTimeout(allPagesSearchTimer);
  // Pequeño debounce para que un vault grande no reordene en cada pulsación.
  allPagesSearchTimer = window.setTimeout(() => {
    allPagesSearchTimer = null;
    allPagesSearchQuery = allPagesSearchInput.value;
    allPagesCurrentPage = 1;
    renderAllPagesView();
    allPagesSearchInput.focus({ preventScroll: true });
  }, 160);
});

const ALL_PAGES_PER_PAGE = 20;
let allPagesCurrentPage = 1;
let allPagesFiltered: PageData[] = [];
let allPagesSearchQuery = "";
let allPagesSearchTimer: number | null = null;

let allPagesViewConfig: AllPagesViewConfig = readAllPagesViewConfig();
let allPagesColumnWidths: Record<string, number> = allPagesViewConfig.widths;
let allPagesRenderedWidths: Record<string, number> = { ...allPagesColumnWidths };
/** Tras el primer arrastre/tecla se respetan los anchos exactos. El reparto
 *  que rellena el ancho visible solo se aplica antes de que el usuario toque
 *  ninguna columna; si no, la columna arrastrada "rebota" al soltarla. */
let allPagesWidthsArePrecise = false;

function enablePreciseAllPagesWidths(): void {
  if (allPagesWidthsArePrecise) return;
  for (const id of visibleAllPagesColumns()) {
    allPagesColumnWidths[id] = allPagesRenderedWidths[id]
      ?? allPagesColumnWidths[id]
      ?? ALL_PAGES_PROPERTY_MIN_WIDTH;
  }
  allPagesWidthsArePrecise = true;
  // A partir de aquí los anchos guardados mandan (también entre sesiones).
  allPagesViewConfig.widthsCustomized = true;
}

function removeAllPagesPropertyColumn(key: string): void {
  const id = allPagesPropertyColumnId(key);
  allPagesViewConfig.propertyColumns =
    allPagesViewConfig.propertyColumns.filter((column) => column !== key);
  allPagesViewConfig.columnOrder =
    allPagesViewConfig.columnOrder.filter((column) => column !== id);
  allPagesViewConfig.hidden =
    allPagesViewConfig.hidden.filter((column) => column !== id);
  delete allPagesColumnWidths[id];
  allPagesViewConfig.widths = allPagesColumnWidths;
  persistAllPagesViewConfig(allPagesViewConfig);
  renderAllPagesColumnVisibilityMenu();
  renderAllPagesView();
}

function moveAllPagesPropertyColumn(fromKey: string, toKey: string): void {
  if (!reorderAllPagesPropertyColumns(allPagesViewConfig, fromKey, toKey)) return;
  persistAllPagesViewConfig(allPagesViewConfig);
  renderAllPagesView();
}

function isAllPagesColumnId(value: unknown): value is AllPagesColumnId {
  return typeof value === "string" &&
    ((ALL_PAGES_COLUMN_IDS as readonly string[]).includes(value) ||
      value.startsWith("property:") && value.length > "property:".length);
}

function visibleAllPagesColumns(): AllPagesColumnId[] {
  return allPagesViewConfig.columnOrder.filter(
    (id) => !allPagesViewConfig.hidden.includes(id)
  );
}

function minAllPagesWidth(id: AllPagesColumnId): number {
  return ALL_PAGES_COLUMNS.find((column) => column.id === id)?.minWidth
    ?? ALL_PAGES_PROPERTY_MIN_WIDTH;
}

function primaryAllPagesSort(): AllPagesSort {
  return allPagesViewConfig.sort[0] ?? "updated-desc";
}

/** Reordena cabeceras y columnas según la configuración guardada. */
function applyAllPagesColumnLayout(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  const propertyKeys = new Set(allPagesViewConfig.propertyColumns);
  const colgroup = table.querySelector("colgroup");
  const headRow = table.querySelector("thead tr");
  if (!colgroup || !headRow) return;

  colgroup.querySelectorAll<HTMLTableColElement>("col[data-col]").forEach((col) => {
    const id = col.dataset.col;
    if (!isAllPagesColumnId(id)) return;
    const key = allPagesPropertyKeyFromColumnId(id);
    if (key !== null && !propertyKeys.has(key)) col.remove();
  });
  headRow.querySelectorAll<HTMLTableCellElement>("th[data-col]").forEach((header) => {
    const id = header.dataset.col;
    if (!isAllPagesColumnId(id)) return;
    const key = allPagesPropertyKeyFromColumnId(id);
    if (key !== null && !propertyKeys.has(key)) header.remove();
  });
  allPagesViewConfig.propertyColumns.forEach((key) => {
    const id = allPagesPropertyColumnId(key);
    if (!Array.from(colgroup.querySelectorAll("col[data-col]"))
      .some((col) => (col as HTMLTableColElement).dataset.col === id)) {
      const col = document.createElement("col");
      col.dataset.col = id;
      colgroup.appendChild(col);
    }
    if (!Array.from(headRow.querySelectorAll("th[data-col]"))
      .some((header) => (header as HTMLTableCellElement).dataset.col === id)) {
      const header = document.createElement("th");
      header.dataset.col = id;
      header.className = "all-pages-property-column-header";
      header.draggable = true;
      header.dataset.sortKey = id;
      header.setAttribute("aria-sort", "none");
      header.title = `${translate("Arrastra para mover la propiedad")}: ${key}`;
      const label = document.createElement("span");
      label.className = "all-pages-property-column-label";
      label.textContent = key;
      const sortIndicator = document.createElement("span");
      sortIndicator.className = "sort-indicator";
      sortIndicator.setAttribute("aria-hidden", "true");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "all-pages-property-column-remove";
      remove.textContent = "×";
      remove.title = translate("Quitar columna de la vista");
      remove.setAttribute("aria-label", `${translate("Quitar columna de la vista")}: ${key}`);
      remove.addEventListener("click", (event) => {
        event.stopPropagation();
        removeAllPagesPropertyColumn(key);
      });
      const resizer = document.createElement("span");
      resizer.className = "col-resizer";
      resizer.dataset.col = id;
      resizer.setAttribute("role", "separator");
      resizer.setAttribute("aria-orientation", "vertical");
      resizer.tabIndex = 0;
      resizer.setAttribute("aria-label", `${translate("Redimensionar columna")}: ${key}`);
      header.append(label, sortIndicator, remove, resizer);
      // Clic en la propiedad padre (no en sus controles hijos) alterna el
      // orden alfabético: apagado → A→Z → Z→A → apagado.
      header.addEventListener("click", (event) => {
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest(".all-pages-property-column-remove, .col-resizer, .all-pages-sort-button")
        ) {
          return;
        }
        const sortKey = `${ALL_PAGES_PROPERTY_SORT_PREFIX}${key}` as AllPagesSortKey;
        const next = nextPropertySort(primaryAllPagesSort(), sortKey);
        setAllPagesSort(next ?? "updated-desc");
      });
      wireAllPagesColumnDrag(header, id);
      headRow.appendChild(header);
    }
  });

  const order = allPagesViewConfig.columnOrder;
  const orderedIds = [...order, "add-column"];
  orderedIds.forEach((id) => {
    const col = Array.from(colgroup.querySelectorAll<HTMLTableColElement>("col[data-col]"))
      .find((item) => item.dataset.col === id);
    if (col) {
      col.style.display = allPagesViewConfig.hidden.includes(id as AllPagesColumnId) ? "none" : "";
      colgroup.appendChild(col);
    }
    const header = Array.from(headRow.querySelectorAll<HTMLTableCellElement>("th[data-col]"))
      .find((item) => item.dataset.col === id);
    if (header) {
      header.hidden = allPagesViewConfig.hidden.includes(id as AllPagesColumnId);
      if (isAllPagesColumnId(id)) wireAllPagesColumnDrag(header, id);
      headRow.appendChild(header);
    }
  });
}
applyAllPagesColumnLayout();

const ALL_PAGES_TOGGLEABLE_COLUMNS = [
  { id: "tags", label: "Etiquetas" },
  { id: "incoming", label: "Entrantes" },
  { id: "outgoing", label: "Salientes" },
  { id: "updated", label: "Última Actualización" },
  { id: "actions", label: "Acciones" },
] as const;

function renderAllPagesColumnVisibilityMenu(): void {
  const menu = document.getElementById("all-pages-columns-menu");
  if (!menu) return;
  menu.replaceChildren();
  menu.setAttribute("aria-label", translate("Columnas"));
  ALL_PAGES_TOGGLEABLE_COLUMNS.forEach(({ id, label }) => {
    const row = document.createElement("label");
    row.className = "all-pages-column-toggle";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !allPagesViewConfig.hidden.includes(id);
    checkbox.addEventListener("change", () => {
      if (!setAllPagesColumnVisibility(allPagesViewConfig, id, checkbox.checked)) return;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    });
    const text = document.createElement("span");
    text.textContent = translate(label);
    row.append(checkbox, text);
    menu.appendChild(row);
  });

  // Propiedades activas: se ocultan/muestran sin borrarlas (la «×» de la
  // cabecera sí las elimina de la vista).
  if (allPagesViewConfig.propertyColumns.length === 0) return;
  const heading = document.createElement("div");
  heading.className = "all-pages-columns-menu-heading";
  heading.textContent = translate("Propiedades");
  menu.appendChild(heading);
  allPagesViewConfig.propertyColumns.forEach((key) => {
    const id = allPagesPropertyColumnId(key);
    const row = document.createElement("label");
    row.className = "all-pages-column-toggle is-property";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !allPagesViewConfig.hidden.includes(id);
    checkbox.addEventListener("change", () => {
      if (!setAllPagesColumnVisibility(allPagesViewConfig, id, checkbox.checked)) return;
      persistAllPagesViewConfig(allPagesViewConfig);
      renderAllPagesView();
    });
    const text = document.createElement("span");
    text.textContent = key;
    row.append(checkbox, text);
    menu.appendChild(row);
  });
}

function setAllPagesColumnMenuOpen(open: boolean): void {
  const button = document.getElementById("all-pages-columns-button");
  const menu = document.getElementById("all-pages-columns-menu");
  if (!button || !menu) return;
  menu.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}

renderAllPagesColumnVisibilityMenu();

document.getElementById("all-pages-columns-button")?.addEventListener("click", (event) => {
  event.stopPropagation();
  const menu = document.getElementById("all-pages-columns-menu");
  setAllPagesColumnMenuOpen(Boolean(menu?.hidden));
});

/**
 * Pide el nombre de la nota nueva y la crea conservando las propiedades del
 * filtro activo, para que no desaparezca de la vista filtrada.
 */
function openNewNoteDialog(): void {
  const { form, body, error, close } = makeModal(translate("Nueva nota"));
  const field = document.createElement("div");
  field.className = "all-pages-modal-field";
  const label = document.createElement("label");
  label.textContent = translate("Nombre de la nota");
  label.htmlFor = "all-pages-new-note-name";
  const input = document.createElement("input");
  input.id = "all-pages-new-note-name";
  input.type = "text";
  input.value = translate("Nueva nota");
  input.autocomplete = "off";
  field.append(label, input);
  body.appendChild(field);

  form.addEventListener("submit", () => {
    void (async () => {
      error.hidden = true;
      const title = input.value.trim();
      if (!title) {
        error.textContent = translate("El nombre de la nota no puede estar vacío.");
        error.hidden = false;
        input.focus();
        return;
      }
      const duplicate = host.getPages().some(
        (page) =>
          host.pageDisplayTitle(page).toLocaleLowerCase() === title.toLocaleLowerCase() ||
          page.title.toLocaleLowerCase() === title.toLocaleLowerCase()
      );
      if (duplicate) {
        error.textContent = translate("Ya existe una nota con ese título.");
        error.hidden = false;
        input.focus();
        return;
      }
      try {
        await host.createPage(
          title,
          propertiesForNewPageFromFilters(filterTreeLeaves(allPagesViewConfig.filterTree))
        );
        close();
        renderAllPagesView();
        host.notify(translate("Nota creada."));
      } catch (createError) {
        error.textContent = createError instanceof Error
          ? createError.message
          : translate("No se pudo crear la nota. Prueba con otro título.");
        error.hidden = false;
      }
    })();
  });

  input.focus();
  input.select();
}

document.getElementById("all-pages-new-note-button")?.addEventListener("click", () => {
  openNewNoteDialog();
});

/** Sincroniza el botón de acción y el checkbox de cabecera con la selección. */
function updateAllPagesSelectionUi(): void {
  const button = document.getElementById("all-pages-selection-button");
  if (button) {
    const count = selectedPageIds.size;
    button.hidden = count === 0;
    const label = `${translate("Añadir propiedad")} (${count})`;
    button.textContent = label;
    button.setAttribute("title", label);
  }
  const exportButton = document.getElementById("all-pages-export-selection");
  if (exportButton) {
    const count = selectedPageIds.size;
    exportButton.hidden = count === 0;
    const label = `${translate("Exportar")} (${count})`;
    exportButton.textContent = label;
    exportButton.setAttribute("title", label);
  }
  const header = document.getElementById("all-pages-select-all") as HTMLInputElement | null;
  if (header) {
    const boxes = [
      ...document.querySelectorAll<HTMLInputElement>(
        "#all-pages-tbody input[data-select-page]"
      ),
    ];
    const checked = boxes.filter((box) => box.checked).length;
    header.checked = boxes.length > 0 && checked === boxes.length;
    header.indeterminate = checked > 0 && checked < boxes.length;
  }
}

document.getElementById("all-pages-select-all")?.addEventListener("change", (event) => {
  const checked = (event.target as HTMLInputElement).checked;
  selectedPageIds = setVisiblePageSelection(selectedPageIds, visiblePageIds, checked);
  document
    .querySelectorAll<HTMLInputElement>("#all-pages-tbody input[data-select-page]")
    .forEach((box) => {
      box.checked = checked;
      box.closest("tr")?.classList.toggle("is-selected", checked);
    });
  updateAllPagesSelectionUi();
});

/** Añade una propiedad a todas las notas seleccionadas. */
function openAddPropertyToSelectionDialog(): void {
  if (selectedPageIds.size === 0) return;
  const keys = allPagesPropertyKeys(visiblePages()).sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
  );
  const { form, body, error, close } = makeModal(translate("Añadir propiedad"));
  const picker = makePropertyPicker(keys);
  body.appendChild(picker.wrapper);

  const valueWrapper = document.createElement("div");
  valueWrapper.className = "all-pages-modal-field";
  const valueLabel = document.createElement("label");
  valueLabel.textContent = translate("Valor");
  valueLabel.htmlFor = "all-pages-selected-property-value";
  const valueInput = document.createElement("input");
  valueInput.id = "all-pages-selected-property-value";
  valueInput.type = "text";
  valueWrapper.append(valueLabel, valueInput);
  body.appendChild(valueWrapper);
  picker.focus();

  form.addEventListener("submit", () => {
    void (async () => {
      error.hidden = true;
      // Se acepta una clave existente elegida de la lista o una escrita a mano.
      const key = picker.selectedKey() || picker.input.value.trim();
      const value = valueInput.value.trim();
      if (!key || !value) {
        error.textContent = translate("Selecciona una propiedad y un valor.");
        error.hidden = false;
        return;
      }
      const targets = [...selectedPageIds];
      let applied = 0;
      try {
        for (const id of targets) {
          const page = host.getPages().find((candidate) => candidate.id === id);
          if (!page) continue;
          const expected = page.frontmatter || [];
          const next = updateAllPagesYamlProperty(expected, key, value);
          // Secuencial a propósito: cada guardado es una lectura-modificación-
          // escritura del frontmatter y no conviene una ráfaga de IPC.
          await host.savePageFrontmatter(id, expected, next);
          applied += 1;
        }
      } catch (saveError) {
        error.textContent = saveError instanceof Error
          ? saveError.message
          : translate("No se pudieron actualizar las propiedades.");
        error.hidden = false;
        return;
      }
      close();
      selectedPageIds.clear();
      renderAllPagesView();
      host.notify(
        `${translate("Propiedad añadida")} · ${applied} ${translate(applied === 1 ? "página" : "páginas")}`
      );
    })();
  });
}

document.getElementById("all-pages-selection-button")?.addEventListener("click", () => {
  openAddPropertyToSelectionDialog();
});

/** Tope de notas seleccionadas para ofrecer reordenación manual antes de exportar. */
const MANUAL_EXPORT_ORDER_LIMIT = 100;

/**
 * Diálogo de orden de exportación (solo con selecciones pequeñas): rejilla de
 * notas que se reordena arrastrando. Resuelve con el orden elegido o `null` si
 * se cancela.
 */
function openExportOrderDialog(pages: PageData[]): Promise<PageData[] | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: PageData[] | null): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const { form, body, close } = makeModal(
      translate("Orden de exportación"),
      translate("Arrastra las notas para reordenarlas: suelta sobre otra para intercambiarlas o con Shift para colocarla debajo."),
      translate("Exportar"),
      "submit",
      () => finish(null)
    );
    form.classList.add("all-pages-export-order-modal");
    let order = sortPagesForExport(pages);
    const list = document.createElement("ol");
    list.className = "all-pages-export-order";
    let dragIndex: number | null = null;
    const clearDropTarget = (): void => {
      list
        .querySelectorAll(".is-drop-target, .is-drop-below")
        .forEach((element) => element.classList.remove("is-drop-target", "is-drop-below"));
    };
    // Flujo por columnas: se fijan las filas al máximo que cabe en la altura
    // del diálogo, para que la columna 1 se llene hasta abajo antes de que la
    // 2 empiece. El alto de fila se mide tras pintar (fuente y padding reales).
    const syncRows = (): void => {
      const style = getComputedStyle(list);
      const rowGap = parseFloat(style.rowGap) || 0;
      const item = list.querySelector<HTMLElement>(".all-pages-export-order-item");
      const rowHeight = item?.getBoundingClientRect().height || 24;
      const declaredMax = parseFloat(style.maxHeight);
      const budget = Number.isFinite(declaredMax)
        ? declaredMax
        : Math.min(window.innerHeight * 0.62, 560);
      const maxRows = Math.max(1, Math.floor((budget + rowGap) / (rowHeight + rowGap)));
      const rows = Math.max(1, Math.min(order.length, maxRows));
      list.style.gridTemplateRows = `repeat(${rows}, auto)`;
    };
    const render = (): void => {
      list.replaceChildren();
      order.forEach((page, index) => {
        const item = document.createElement("li");
        item.className = "all-pages-export-order-item";
        item.draggable = true;
        const grip = document.createElement("span");
        grip.className = "all-pages-export-order-grip";
        grip.textContent = "⠿";
        grip.setAttribute("aria-hidden", "true");
        const title = document.createElement("span");
        title.className = "all-pages-export-order-title";
        title.textContent = host.pageDisplayTitle(page);
        title.title = title.textContent;
        item.append(grip, title);

        item.addEventListener("dragstart", (event) => {
          dragIndex = index;
          item.classList.add("is-dragging");
          if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", String(index));
          }
        });
        item.addEventListener("dragend", () => {
          dragIndex = null;
          item.classList.remove("is-dragging");
          clearDropTarget();
        });
        item.addEventListener("dragover", (event) => {
          if (dragIndex === null || dragIndex === index) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
          clearDropTarget();
          // Shift = insertar debajo; sin modificador = intercambiar posiciones.
          item.classList.add(event.shiftKey ? "is-drop-below" : "is-drop-target");
        });
        item.addEventListener("drop", (event) => {
          event.preventDefault();
          const from = dragIndex ?? Number(event.dataTransfer?.getData("text/plain"));
          if (!Number.isInteger(from)) return;
          order = event.shiftKey
            ? movePageBelow(order, from, index)
            : swapPage(order, from, index);
          dragIndex = null;
          render();
        });
        list.appendChild(item);
      });
      if (list.isConnected) syncRows();
    };
    body.appendChild(list);
    render();
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      finish([...order]);
      close();
    });
  });
}

document.getElementById("all-pages-export-selection")?.addEventListener("click", (event) => {
  const exportButton = event.currentTarget as HTMLButtonElement;
  void (async () => {
    const selected = host.getPages().filter((page) => selectedPageIds.has(page.id));
    if (selected.length === 0) return;
    // Con selecciones pequeñas se puede reordenar a mano; con muchas, alfabético.
    const pages =
      selected.length > 1 && selected.length < MANUAL_EXPORT_ORDER_LIMIT
        ? await openExportOrderDialog(selected)
        : sortPagesForExport(selected);
    if (!pages) return;
    // El botón hace de indicador de precarga: «Exportando… N/M».
    exportButton.disabled = true;
    try {
      await host.exportPagesAsText(pages, (done, total) => {
        exportButton.textContent = `${translate("Exportando")}… ${done}/${total}`;
      });
    } catch (error) {
      console.error("No se pudieron exportar las páginas:", error);
      host.notify(
        error instanceof Error
          ? error.message
          : translate("No se pudo exportar la página. Revisa la consola para más detalles.")
      );
    } finally {
      exportButton.disabled = false;
      updateAllPagesSelectionUi();
    }
  })();
});

document.getElementById("all-pages-columns-menu")?.addEventListener("click", (event) => {
  event.stopPropagation();
});

document.getElementById("all-pages-columns-menu")?.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  event.preventDefault();
  setAllPagesColumnMenuOpen(false);
  document.getElementById("all-pages-columns-button")?.focus({ preventScroll: true });
});

document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(".all-pages-columns-control")) return;
  setAllPagesColumnMenuOpen(false);
});

/** Caché de enlaces salientes por nota y epoch del vault (evita reescanear
 * cientos de bullets en cada render). */
const outgoingLinkCache = new Map<string, { epoch: number; titles: string[] }>();

function cachedOutgoingLinkTitles(page: PageData): string[] {
  const epoch = host.getVersionView().getPageVersion(page);
  const cached = outgoingLinkCache.get(page.path);
  if (cached && cached.epoch === epoch) return cached.titles;
  const titles = outgoingLinkTitles(page);
  outgoingLinkCache.set(page.path, { epoch, titles });
  return titles;
}

/** Tope de notas que se muestrean para calcular el fit-content de una columna. */
const FIT_SCAN_LIMIT = 1000;

/**
 * Ancho ajustado al contenido real de una columna (fit-content): el mayor
 * entre su cabecera y sus celdas, sin truncar nada en una línea.
 */
function fitAllPagesColumnWidth(id: AllPagesColumnId): number {
  const all = visiblePages();
  const pages = all.length > FIT_SCAN_LIMIT ? all.slice(0, FIT_SCAN_LIMIT) : all;
  const key = allPagesPropertyKeyFromColumnId(id);
  if (key !== null) {
    const checklist = (allPagesViewConfig.propertyTypes[key] ?? "text") === "checklist";
    // Cabecera: nombre + botón quitar + padding. Celdas: el valor o la casilla.
    let width = key.length * 8 + 48;
    for (const page of pages) {
      const value = pagePropertyValue(page, key) || "";
      width = Math.max(width, value.length * 7.5 + 32);
    }
    if (checklist) width = Math.max(width, 72);
    return Math.min(420, Math.max(ALL_PAGES_PROPERTY_MIN_WIDTH, Math.round(width)));
  }
  if (id === "actions") {
    // Dos botones de acción + separación + padding de la celda.
    return 2 * 32 + 4 + 24;
  }
  if (id === "tags") return 120;
  if (id === "incoming" || id === "outgoing") return 150;
  if (id === "title") {
    let longest = 0;
    for (const page of pages) {
      longest = Math.max(longest, host.pageDisplayTitle(page).length);
    }
    return Math.min(480, Math.max(ALL_PAGES_TITLE_FIT_MIN, Math.round(longest * 7.2) + 52));
  }
  if (id === "updated") {
    // "10 dic 2026, 2:13" + padding de la celda.
    return 150;
  }
  return minAllPagesWidth(id);
}

export function applyAllPagesColumnWidths(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  if (allPagesWidthsArePrecise || allPagesViewConfig.widthsCustomized) {
    const widths: Record<string, number> = {};
    let total = 44 + 40;
    for (const id of visibleAllPagesColumns()) {
      const width = Math.max(
        minAllPagesWidth(id),
        Math.min(1200, Math.round(allPagesColumnWidths[id] ?? fitAllPagesColumnWidth(id)))
      );
      widths[id] = width;
      total += width;
    }
    allPagesRenderedWidths = widths;
    // Con table-layout:fixed, un <colgroup> más estrecho que la tabla se
    // estira solo. Fijar el ancho de la tabla al de las columnas evita ese
    // rebote y deja el desplazamiento horizontal al contenedor si hace falta.
    table.style.width = `${total}px`;
  } else {
    // Sin anchos propios: cada columna se ajusta a su contenido (fit-content),
    // igual que al hacer doble clic en su asa. La tabla no se estira para
    // rellenar la sección: el espacio sobrante queda a la derecha.
    const widths: Record<string, number> = {};
    let total = 44 + 40;
    for (const id of visibleAllPagesColumns()) {
      const width = Math.max(
        minAllPagesWidth(id),
        Math.min(1200, Math.round(fitAllPagesColumnWidth(id)))
      );
      widths[id] = width;
      total += width;
    }
    allPagesRenderedWidths = widths;
    table.style.width = `${total}px`;
  }
  table.querySelectorAll<HTMLTableColElement>("colgroup col[data-col]").forEach((col) => {
    const id = col.dataset.col;
    if (id === "add-column") {
      col.style.width = "44px";
      return;
    }
    if (id === "select") {
      col.style.width = "40px";
      return;
    }
    if (isAllPagesColumnId(id)) {
      col.style.width = `${allPagesRenderedWidths[id]}px`;
    }
  });
}

function persistAllPagesColumnWidths(): void {
  allPagesViewConfig.widths = { ...allPagesColumnWidths };
  persistAllPagesViewConfig(allPagesViewConfig);
  // Al cambiar anchos, los chips visibles de las listas se recalculan.
  requestAnimationFrame(fitAllPagesListCells);
}

/** Actualiza `aria-sort` y el indicador visible de la cabecera activa. */
function syncAllPagesSortHeaders(): void {
  const table = document.getElementById("all-pages-table") as HTMLTableElement | null;
  if (!table) return;
  const primary = primaryAllPagesSort();
  const { key, direction } = parseAllPagesSort(primary);
  const sortKeyOf = (item: AllPagesSort): string => parseAllPagesSort(item).key;
  const priority = (sortKey: string): number =>
    allPagesViewConfig.sort.findIndex((item) => sortKeyOf(item) === sortKey);
  table.querySelectorAll<HTMLTableCellElement>("th[data-sort-key]").forEach((th) => {
    const active = th.dataset.sortKey === key;
    th.setAttribute("aria-sort", active ? (direction === "asc" ? "ascending" : "descending") : "none");
    const indicator = th.querySelector<HTMLElement>(".sort-indicator");
    if (indicator) {
      const rank = priority(th.dataset.sortKey || "");
      indicator.replaceChildren();
    if (active) {
      indicator.appendChild(statusIcon(direction === "asc" ? "chevronUp" : "chevronDown"));
      if (rank > 0) indicator.appendChild(document.createTextNode(String(rank + 1)));
    }
    }
  });
}

function setAllPagesSort(next: AllPagesSort): void {
  allPagesViewConfig.sort = [next];
  persistAllPagesViewConfig(allPagesViewConfig);
  allPagesCurrentPage = 1;
  renderAllPagesView();
}

/* Delegación: la tabla no se reconstruye entera salvo las filas, pero las
   cabeceras viven en el HTML estático; se enlazan una sola vez. */
document.addEventListener("click", (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const button = target.closest<HTMLElement>(".all-pages-sort-button");
  if (!button) return;
  const key = button.dataset.sortKey;
  if (key !== "title" && key !== "updated") return;
  setAllPagesSort(nextAllPagesSort(primaryAllPagesSort(), key));
});

document.addEventListener("keydown", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("col-resizer")) return;
  const id = target.dataset.col;
  if (!isAllPagesColumnId(id)) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  enablePreciseAllPagesWidths();
  const delta = event.key === "ArrowRight" ? 20 : -20;
  allPagesColumnWidths[id] = Math.max(
    minAllPagesWidth(id),
    Math.min(1200, allPagesRenderedWidths[id] + delta)
  );
  applyAllPagesColumnWidths();
  persistAllPagesColumnWidths();
});

/* Doble clic en el asa: encaja la columna a su contenido, como en una hoja de
   cálculo. En columnas fijas vuelve a su ancho mínimo por defecto. */
document.addEventListener("dblclick", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("col-resizer")) return;
  const id = target.dataset.col;
  if (!isAllPagesColumnId(id)) return;
  event.preventDefault();
  enablePreciseAllPagesWidths();
  allPagesColumnWidths[id] = fitAllPagesColumnWidth(id);
  applyAllPagesColumnWidths();
  persistAllPagesColumnWidths();
});

/* Arrastre de los asas de columna. Se usa captura de puntero para que el
   gesto siga funcionando aunque el cursor salga de la cabecera. */
document.addEventListener("pointerdown", (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("col-resizer")) return;
  const id = target.dataset.col;
  if (!isAllPagesColumnId(id)) return;
  event.preventDefault();
  enablePreciseAllPagesWidths();
  const startX = event.clientX;
  const startWidth = allPagesRenderedWidths[id];
  target.setPointerCapture(event.pointerId);
  target.classList.add("is-resizing");

  const onMove = (moveEvent: PointerEvent): void => {
    const delta = moveEvent.clientX - startX;
    allPagesColumnWidths[id] = Math.max(
      minAllPagesWidth(id),
      Math.min(1200, startWidth + delta)
    );
    applyAllPagesColumnWidths();
  };

  const finish = (): void => {
    target.classList.remove("is-resizing");
    target.removeEventListener("pointermove", onMove);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", finish);
    persistAllPagesColumnWidths();
  };

  target.addEventListener("pointermove", onMove);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", finish);
});

/* La tabla se reajusta al cambiar el tamaño de la ventana para seguir
  ocupando todo el ancho visible, incluso con columnas redimensionadas. */
window.addEventListener("resize", () => {
  if (host.getView() !== "all-pages") return;
  applyAllPagesColumnWidths();
  requestAnimationFrame(fitAllPagesListCells);
});

/** Tope de chips por celda en las columnas de etiquetas/enlaces. */

/**
 * Celda de lista acotada (etiquetas, enlaces entrantes/salientes): todos los
 * valores juntos en UNA línea; si no caben, un `+` despliega el resto sin salir
 * de la tabla. Cuántos se ven lo decide `fitAllPagesListCells()` según el ancho.
 */
function createListCell(
  values: readonly string[],
  className: string,
  onOpen?: (value: string) => void
): HTMLTableCellElement {
  const cell = document.createElement("td");
  cell.className = "all-pages-list-cell";
  if (values.length === 0) {
    cell.classList.add("is-empty");
    cell.textContent = "—";
    return cell;
  }
  const line = document.createElement("div");
  line.className = "all-pages-list-values";
  line.title = values.join(" · ");
  values.forEach((value) => {
    const chip = document.createElement(onOpen ? "button" : "span");
    chip.className = className;
    chip.textContent = value;
    if (onOpen) {
      (chip as HTMLButtonElement).type = "button";
      chip.addEventListener("click", (event) => {
        event.stopPropagation();
        onOpen(value);
      });
    }
    line.appendChild(chip);
  });
  if (values.length > 1) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "all-pages-list-toggle";
    toggle.textContent = "+";
    toggle.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", translate("Mostrar todos"));
    toggle.addEventListener("click", (event) => {
      event.stopPropagation();
      const expanded = line.classList.toggle("is-expanded");
      toggle.textContent = expanded ? "−" : "+";
      toggle.setAttribute("aria-expanded", String(expanded));
      fitAllPagesListCells();
    });
    line.appendChild(toggle);
  }
  cell.appendChild(line);
  return cell;
}

/**
 * Ajusta cada celda de lista a su ancho: deja los chips completos que caben y
 * muestra el `+` cuando hay alguno oculto. Desplegada, los muestra todos.
 */
function fitAllPagesListCells(): void {
  document
    .querySelectorAll<HTMLElement>("#all-pages-tbody .all-pages-list-values")
    .forEach((line) => {
      const toggle = line.querySelector<HTMLElement>(".all-pages-list-toggle");
      if (!toggle) return;
      const chips = Array.from(line.children).filter(
        (child): child is HTMLElement => child !== toggle
      );
      chips.forEach((chip) => {
        chip.hidden = false;
      });
      toggle.hidden = false;

      if (line.classList.contains("is-expanded")) return;

      const available = line.clientWidth - toggle.offsetWidth - 3;
      let used = 0;
      let shown = 0;
      for (const chip of chips) {
        const width = chip.offsetWidth + (shown > 0 ? 3 : 0);
        if (used + width > available) break;
        used += width;
        shown += 1;
      }
      chips.forEach((chip, index) => {
        chip.hidden = index >= shown;
      });
      // Si caben todos, no hace falta el desplegable.
      toggle.hidden = shown >= chips.length;
    });
}

/** Abre una nota existente desde un chip; si no existe, no crea nada. */
function openExistingPage(title: string): void {
  if (!host.getPages().some((page) => page.title === title)) return;
  void host.loadPage(title);
}

/**
 * Hace arrastrable una cabecera de columna (fija o de propiedad) para
 * reordenarla horizontalmente. Idempotente: se enlaza una sola vez.
 */
function wireAllPagesColumnDrag(header: HTMLElement, id: AllPagesColumnId): void {
  if (header.dataset.dragWired === "true") return;
  header.dataset.dragWired = "true";
  header.draggable = true;

  header.addEventListener("dragstart", (event) => {
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest(".col-resizer, .all-pages-property-column-remove")
    ) {
      event.preventDefault();
      return;
    }
    if (!event.dataTransfer) return;
    event.dataTransfer.setData("text/plain", id);
    event.dataTransfer.effectAllowed = "move";
    header.classList.add("is-dragging");
  });
  header.addEventListener("dragend", () => {
    header.classList.remove("is-dragging", "is-drop-target");
  });
  header.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("text/plain")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    header.classList.add("is-drop-target");
  });
  header.addEventListener("dragleave", (event) => {
    const relatedTarget = event.relatedTarget;
    if (!(relatedTarget instanceof Node) || !header.contains(relatedTarget)) {
      header.classList.remove("is-drop-target");
    }
  });
  header.addEventListener("drop", (event) => {
    event.preventDefault();
    header.classList.remove("is-drop-target");
    const draggedId = event.dataTransfer?.getData("text/plain");
    if (!isAllPagesColumnId(draggedId) || draggedId === id) return;
    // Entre propiedades se conserva el orden de `propertyColumns`; el resto
    // usa el orden completo de columnas.
    const draggedKey = allPagesPropertyKeyFromColumnId(draggedId);
    const targetKey = allPagesPropertyKeyFromColumnId(id);
    if (draggedKey !== null && targetKey !== null) {
      moveAllPagesPropertyColumn(draggedKey, targetKey);
      return;
    }
    if (!reorderAllPagesColumns(allPagesViewConfig, draggedId, id)) return;
    persistAllPagesViewConfig(allPagesViewConfig);
    renderAllPagesView();
  });
}

export function renderAllPagesView() {
  const tbody = document.getElementById("all-pages-tbody") as HTMLTableSectionElement;
  const countEl = document.getElementById("all-pages-count") as HTMLSpanElement;
  const paginationEl = document.getElementById("all-pages-pagination") as HTMLElement;
  const prevBtn = document.getElementById("all-pages-prev") as HTMLButtonElement;
  const nextBtn = document.getElementById("all-pages-next") as HTMLButtonElement;
  const pageInfoEl = document.getElementById("all-pages-page-info") as HTMLSpanElement;
  renderAllPagesPropertyControls();
  renderAllPagesViewSwitcher();
  const newNoteButton = document.getElementById("all-pages-new-note-button");
  if (newNoteButton) {
    const label = translate("Nueva nota");
    newNoteButton.title = label;
    newNoteButton.setAttribute("aria-label", label);
  }
  tbody.innerHTML = "";
  applyAllPagesColumnLayout();
  applyAllPagesColumnWidths();
  syncAllPagesSortHeaders();

  const allPages = visiblePages();
  const visibleColumnIds = visibleAllPagesColumns();
  // Índice inverso de enlaces solo si la columna se muestra; se apoya en la
  // caché por nota para no reescanear cientos de bullets por página.
  const incomingByTitle = visibleColumnIds.includes("incoming")
    ? incomingLinksByTitle(allPages, cachedOutgoingLinkTitles)
    : null;
  const searchedPages = filterAllPages(allPages, allPagesSearchQuery, host.pageDisplayTitle);
  const propertyFilteredPages = searchedPages.filter((page) =>
    matchesFilterTree(page, allPagesViewConfig.filterTree)
  );
  allPagesFiltered = sortAllPagesMulti(
    propertyFilteredPages,
    allPagesViewConfig.sort,
    host.pageDisplayTitle,
    host.flashcardPageCreatedMs
  );

  // Compatibilidad con bóvedas/cachés antiguas sin `createdAtMs`: se pide la
  // fecha de creación al backend una sola vez y se repinta. Con el snapshot
  // nuevo de Rust esta llamada no se hace.
  const missingCreatedTimes = allPages.some(
    (page) => !page.journalDate && typeof page.createdAtMs !== "number"
  );
  if (missingCreatedTimes && host.getView() === "all-pages") {
    void host.fillFlashcardPagesCreatedTimes(allPages.map((page) => page.title)).then((changed) => {
      if (changed && host.getView() === "all-pages") renderAllPagesView();
    });
  }

  const filteredCount = allPagesFiltered.length;
  countEl.innerText = `${filteredCount} ${translate(filteredCount === 1 ? "página" : "páginas")}`;

  const totalPages = Math.max(1, Math.ceil(allPagesFiltered.length / ALL_PAGES_PER_PAGE));
  if (allPagesCurrentPage > totalPages) allPagesCurrentPage = totalPages;

  const start = (allPagesCurrentPage - 1) * ALL_PAGES_PER_PAGE;
  const end = start + ALL_PAGES_PER_PAGE;
  const pageSlice = allPagesFiltered.slice(start, end);
  visiblePageIds = pageSlice.map((page) => page.id);
  selectedPageIds = prunePageSelection(
    selectedPageIds,
    new Set(allPages.map((page) => page.id))
  );

  // Show/hide pagination
  if (totalPages > 1) {
    paginationEl.hidden = false;
    prevBtn.disabled = allPagesCurrentPage === 1;
    nextBtn.disabled = allPagesCurrentPage === totalPages;
    pageInfoEl.textContent = `Página ${allPagesCurrentPage} de ${totalPages}`;
  } else {
    paginationEl.hidden = true;
  }

  if (pageSlice.length === 0) {
    const row = document.createElement("tr");
    const emptyCell = document.createElement("td");
    emptyCell.colSpan = Math.max(1, visibleAllPagesColumns().length + 2);
    emptyCell.className = "all-pages-empty";
    emptyCell.textContent = allPages.length === 0
      ? translate("Todavía no hay páginas en esta bóveda.")
      : countFilterLeaves(allPagesViewConfig.filterTree) > 0
        ? translate("No hay páginas que coincidan con los filtros.")
        : translate("No hay notas cuyo título coincida con la búsqueda.");
    row.appendChild(emptyCell);
    tbody.appendChild(row);
  }

  pageSlice.forEach((p) => {
    const row = document.createElement("tr");
    row.classList.toggle("is-selected", selectedPageIds.has(p.id));

    // Casilla de selección múltiple para aplicar propiedades en lote.
    const selectCell = document.createElement("td");
    selectCell.className = "all-pages-select-cell";
    const selectBox = document.createElement("input");
    selectBox.type = "checkbox";
    selectBox.checked = selectedPageIds.has(p.id);
    selectBox.dataset.selectPage = p.id;
    selectBox.setAttribute("aria-label", `${translate("Seleccionar")}: ${p.title}`);
    selectBox.addEventListener("change", () => {
      selectedPageIds = togglePageSelection(selectedPageIds, p.id, selectBox.checked);
      row.classList.toggle("is-selected", selectBox.checked);
      updateAllPagesSelectionUi();
    });
    selectCell.appendChild(selectBox);
    row.appendChild(selectCell);

    const nameCell = document.createElement("td");
    const linkCell = document.createElement("div");
    linkCell.className = "page-link-cell";
    linkCell.dataset.title = p.title;

    // Icono SVG según tipo de nota, en color accent (mismo helper que el
    // panel de referencias y el tablero Kanban).
    const iconWrap = createPageIcon(Boolean(p.isJournal));

    const title = document.createElement("span");
    title.className = "all-pages-title-text";
    const displayTitle = host.pageDisplayTitle(p);
    title.textContent = displayTitle;
    title.title = displayTitle;
    linkCell.append(iconWrap, title);
    if (isTemplatePage(p)) {
      // Indicador compacto de plantilla (la nota vive en templates/).
      const badge = document.createElement("span");
      badge.className = "all-pages-template-badge";
      badge.textContent = "P";
      badge.title = translate("Plantilla");
      badge.setAttribute("aria-label", translate("Plantilla"));
      linkCell.appendChild(badge);
    }
    nameCell.appendChild(linkCell);

    const updatedCell = document.createElement("td");
    updatedCell.style.color = "var(--ls-text-muted)";
    updatedCell.style.fontSize = host.scaledFontSize(13);
    updatedCell.textContent = formatPageDate(pageUpdatedMs(p), currentLanguage());

    const actionsCell = document.createElement("td");
    actionsCell.className = "all-pages-actions-cell";

    const exportButton = createTableActionButton(
      "Exportar como texto (.txt)",
      "all-pages-row-export",
      ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"]
    );
    exportButton.addEventListener("click", async (event) => {
      event.stopPropagation();
      try {
        await host.exportPageAsText(p);
      } catch (error) {
        console.error("No se pudo exportar la página:", error);
        host.notify(
          error instanceof Error
            ? error.message
            : translate("No se pudo exportar la página. Revisa la consola para más detalles.")
        );
      }
    });

    const deleteButton = createTableActionButton(
      "Eliminar página",
      "btn-table-delete",
      ["M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6", "M10 11v6", "M14 11v6"]
    );
    deleteButton.dataset.id = p.id;
    // Los botones van en un envoltorio flex dentro del <td>: poner
    // `display:flex` en la celda la saca del layout de tabla y se solapa con
    // las columnas vecinas.
    const actionsWrap = document.createElement("div");
    actionsWrap.className = "all-pages-actions";
    actionsWrap.append(exportButton, deleteButton);
    actionsCell.appendChild(actionsWrap);

    const cells: Partial<Record<AllPagesColumnId, HTMLTableCellElement>> = {
      title: nameCell,
      updated: updatedCell,
      actions: actionsCell,
    };
    // Solo se construye lo visible: con miles de notas, escanear cada fila
    // para columnas ocultas es trabajo tirado.
    if (visibleColumnIds.includes("tags")) {
      cells.tags = createListCell(pageTags(p), "all-pages-tag-chip");
    }
    if (incomingByTitle) {
      cells.incoming = createListCell(
        incomingByTitle.get(p.title.toLocaleLowerCase()) ?? [],
        "all-pages-link-chip",
        openExistingPage
      );
    }
    if (visibleColumnIds.includes("outgoing")) {
      cells.outgoing = createListCell(
        cachedOutgoingLinkTitles(p),
        "all-pages-link-chip",
        openExistingPage
      );
    }
    allPagesViewConfig.propertyColumns.forEach((key) => {
      cells[allPagesPropertyColumnId(key)] = createAllPagesPropertyCell(
        p,
        key,
        allPagesViewConfig.propertyTypes[key] ?? "text"
      );
    });
    visibleAllPagesColumns().forEach((id) => {
      const cell = cells[id];
      if (cell) row.appendChild(cell);
    });
    const addColumnCell = document.createElement("td");
    addColumnCell.dataset.col = "add-column";
    addColumnCell.className = "all-pages-add-column-cell";
    row.appendChild(addColumnCell);

    row.querySelector(".page-link-cell")?.addEventListener("click", () => {
      host.loadPage(p.title);
    });

    row.addEventListener("contextmenu", (e: MouseEvent) => {
      e.preventDefault();
      // El listener global de `contextmenu` en document cierra todos los
      // menús; sin stopPropagation se cerraría el menú recién abierto aquí.
      // El resto de vistas (sidebar, bullets, tablas) ya lo hacen así.
      e.stopPropagation();
      host.showSidebarContextMenu(e.clientX, e.clientY, p.id, p.title);
    });

    deleteButton.addEventListener("click", async (e) => {
      e.stopPropagation();
      const confirmed = await host.confirmAction(`¿Eliminar la página "${p.title}" permanentemente?`, "Eliminar");
      if (confirmed) {
        host.deletePage(p.id);
        // Mantener sincronizado el selector de notas de Flashcards.
        host.renderFlashcardPagesFilter(true);
        renderAllPagesView();
        host.renderSidebar();
        if (p.id === host.getPage().id) {
          const remaining = host.getPages();
          host.loadPage(remaining[0]?.title || "Bienvenido");
        }
        host.notify(`Página "${p.title}" eliminada`);
      }
    });

    tbody.appendChild(row);
  });
  // Ajusta los chips visibles de cada lista al ancho real de su columna.
  requestAnimationFrame(fitAllPagesListCells);
  updateAllPagesSelectionUi();
}
