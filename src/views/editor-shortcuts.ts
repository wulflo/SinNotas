/**
 * Atajos y teclado del editor de bloques de Desktop: navegación entre bullets,
 * Enter/borrado, indentación, mover bloques, formato y comandos de tarjeta.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para el estado del
 * editor y las acciones que siguen en la aplicación.
 */
import type { CursorState, PageData } from "../types";
import { isTauri } from "@tauri-apps/api/core";
import { translate } from "../i18n";
import {
  deleteOrMergeBlock,
  enterAtEnd,
  getFlatVisibleBlocks,
  indentBlock,
  outdentBlock,
  splitBlock,
} from "../editor/tree-engine";
import {
  getCaretOffset,
  selectEditorRange,
  serializeEditorContent,
  setCaretOffset,
} from "../editor/content-editable";
import { matchesShortcut } from "../shortcuts";
import type { DocumentHistory } from "../editor/history";
import type { NoteScrollNavController } from "../editor/note-scroll-nav";
import type { ReferencePaneController } from "./reference-pane";
import type { NoteFindController } from "./note-find-bar";
import {
  checkboxValue,
  isCheckboxChecked,
  type ConfiguredPropertyTypes,
  type PropertyRow,
} from "./property-rows";
import {
  editableAllPagesYaml,
  normalizeAllPagesYaml,
} from "./all-pages-properties";
import { propertyRowsFromYaml, mergePropertyRowsIntoYaml } from "./property-rows";
import { writePinnedToFrontmatter } from "../store/pinned-frontmatter";
import { handleSlashMenuKeyDown } from "./slash-menu";
import { handleQueryAutocompleteKeyDown } from "./query-autocomplete";
import { handleWikilinkAutocompleteKeyDown } from "./wikilink-autocomplete";
import { scheduleRenderBacklinks } from "./backlinks-panel";
import {
  copySelectedBullets,
  cutSelectedBullets,
  deleteSelectedBullets,
  getBulletSelection,
  getBulletSelectionAnchorId,
  indentSelectedBullets,
  outdentSelectedBullets,
  selectAllBullets,
  selectBulletRange,
} from "./bullet-selection";

export interface EditorShortcutsHost {
  getCurrentPage(): PageData;
  setCurrentPage(page: PageData): void;
  ensurePageLoaded(page: PageData): Promise<PageData>;
  renderEditor(): void;
  getCursorState(): CursorState | null;
  setCursorState(state: CursorState | null): void;
  getBlocksContainer(): HTMLElement;
  getDocumentHistory(): DocumentHistory;
  getEnterOutdentedBlockId(): string | null;
  setEnterOutdentedBlockId(id: string | null): void;
  getLastValidPageTitle(): string;
  setLastValidPageTitle(title: string): void;
  getNoteFind(): NoteFindController;
  getNoteScrollNav(): NoteScrollNavController | null;
  getPagePropertiesContainer(): HTMLElement;
  getPageTitleHeading(): HTMLElement;
  getReferencePaneController(): ReferencePaneController;
  propertyValueSuggestions(key: string, query: string, limit?: number): string[];
  /** Tipos declarados para claves concretas (p. ej. hábitos); mandan sobre la inferencia. */
  getPropertyTypes?(): ConfiguredPropertyTypes;
  createBasicCardFromSelection(page: PageData): boolean;
  createClozeCardFromSelection(page: PageData): boolean;
  createIndividualClozeCardFromSelection(page: PageData): boolean;
  openTemplatePicker(blockId: string): void;
  /** Abre el selector de callouts para insertar en ese bloque. */
  openCalloutPicker(blockId: string): void;
  deleteFlashcardsInSelection(page: PageData): boolean;
  renderBlocks(): void;
  setHeadbarTitle(title: string): void;
  savePage(page: PageData, propagateError?: boolean): Promise<void>;
  getPages(): PageData[];
  getPageByTitle(title: string): PageData | undefined;
}

let host: EditorShortcutsHost | null = null;

export function configureEditorShortcuts(next: EditorShortcutsHost): void {
  host = next;
}

function getHost(): EditorShortcutsHost {
  if (!host) throw new Error("editor-shortcuts: falta configureEditorShortcuts()");
  return host;
}
export function handleEditorKeyDown(e: KeyboardEvent, blockId: string, page: PageData = getHost().getCurrentPage(), editorElement?: HTMLElement) {
  const root = editorElement?.closest<HTMLElement>(".blocks-tree") ?? getHost().getBlocksContainer();
  const editor = editorElement ?? root.querySelector<HTMLElement>(
    `.block-editor[data-id="${blockId}"]`
  );
  if (!editor) return;

  if (e.key !== "Enter" || e.shiftKey) getHost().setEnterOutdentedBlockId(null);

  if (handleSlashMenuKeyDown(e)) return;

  if (handleQueryAutocompleteKeyDown(e, editor)) return;

  if (handleWikilinkAutocompleteKeyDown(e, editor)) return;

  const offset = getCaretOffset(editor);
  const textLen = serializeEditorContent(editor).length;
  const hasTextSelection = Boolean(window.getSelection() && !window.getSelection()?.isCollapsed);
  const hasBulletSelection = getBulletSelection().length > 0;

  // Selección múltiple de bullets: las operaciones de grupo (indentar,
  // desindentar, borrar) tienen prioridad sobre las de un solo bloque y
  // funcionan aunque haya una selección de texto nativa residual (creada,
  // p. ej., por un arrastre real de ratón sobre los bullets).
  if (getBulletSelection().length > 1) {
    if (matchesShortcut(e, "indent")) {
      e.preventDefault();
      indentSelectedBullets(page);
      return;
    }
    if (matchesShortcut(e, "outdent")) {
      e.preventDefault();
      outdentSelectedBullets(page);
      return;
    }
    if (e.key === "ArrowRight" && e.altKey) {
      e.preventDefault();
      indentSelectedBullets(page);
      return;
    }
    if (e.key === "ArrowLeft" && e.altKey) {
      e.preventDefault();
      outdentSelectedBullets(page);
      return;
    }
    if (matchesShortcut(e, "deleteBullets") || e.key === "Backspace") {
      e.preventDefault();
      void deleteSelectedBullets(page);
      return;
    }
  }

  if (hasBulletSelection && !hasTextSelection && matchesShortcut(e, "copyBullets")) {
    e.preventDefault();
    void copySelectedBullets(page);
    return;
  }

  if (hasBulletSelection && !hasTextSelection && matchesShortcut(e, "cutBullets")) {
    e.preventDefault();
    void cutSelectedBullets(page);
    return;
  }

  if (hasBulletSelection && !hasTextSelection && (matchesShortcut(e, "deleteBullets") || e.key === "Backspace")) {
    e.preventDefault();
    void deleteSelectedBullets(page);
    return;
  }

  // Atajos de selección masiva y tarjetas.
  // Mod+E selecciona todos los bullets de la nota; Mod+A (en un editor de
  // bloque) selecciona todo el contenido del bullet en foco.
  if (matchesShortcut(e, "selectAll")) {
    e.preventDefault();
    selectAllBullets(page);
    return;
  }
  if (matchesShortcut(e, "selectAllText")) {
    e.preventDefault();
    // Todo el contenido del bullet cuyo editor tiene el foco; si el foco no
    // está en un editor de bloque, se amplía la selección a toda la página.
    const target = e.target;
    const inBlockEditor = editor && target instanceof Node && editor.contains(target);
    if (inBlockEditor) {
      selectEditorRange(editor, 0, serializeEditorContent(editor).length);
    } else if (hasBulletSelection) {
      selectAllBullets(page);
    }
    return;
  }

  // Crear tarjeta básica desde la selección (o el bullet actual).
  if (matchesShortcut(e, "createCard")) {
    e.preventDefault();
    getHost().createBasicCardFromSelection(page);
    return;
  }

  // Crear tarjeta cloze (==…==) desde la selección (o el bullet actual).
  if (matchesShortcut(e, "createClozeCard")) {
    e.preventDefault();
    getHost().createClozeCardFromSelection(page);
    return;
  }

  // Crear cloze individual ({{…}}): una tarjeta por hueco, hermanas del bloque.
  if (matchesShortcut(e, "createIndividualClozeCard")) {
    e.preventDefault();
    getHost().createIndividualClozeCardFromSelection(page);
    return;
  }

  // Abrir el selector de plantillas para insertar en este bloque.
  if (matchesShortcut(e, "insertTemplate")) {
    e.preventDefault();
    getHost().openTemplatePicker(blockId);
    return;
  }

  // Abrir el selector de callouts para insertar en este bloque.
  if (matchesShortcut(e, "insertCallout")) {
    e.preventDefault();
    getHost().openCalloutPicker(blockId);
    return;
  }

  // Quitar los marcadores de flashcard de la selección.
  if (matchesShortcut(e, "removeCards")) {
    e.preventDefault();
    getHost().deleteFlashcardsInSelection(page);
    return;
  }

  const selectUp = matchesShortcut(e, "selectAdjacentUp");
  const selectDown = matchesShortcut(e, "selectAdjacentDown");
  if (
    (selectUp && offset === 0) ||
    (selectDown && offset >= textLen)
  ) {
    const visible = getFlatVisibleBlocks(page.blocks);
    const currentIndex = visible.findIndex((block) => block.id === blockId);
    const nextIndex = currentIndex + (selectUp ? -1 : 1);
    const target = visible[nextIndex];
    if (target) {
      e.preventDefault();
      selectBulletRange(getBulletSelectionAnchorId() || blockId, target.id, false, page);
      const targetEditor = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${target.id}"]`
      );
      if (targetEditor) {
        targetEditor.focus();
        setCaretOffset(
          targetEditor,
          selectUp ? serializeEditorContent(targetEditor).length : 0
        );
      }
    }
    return;
  }

  if (matchesShortcut(e, "newBullet")) {
    e.preventDefault();
    if (offset >= textLen) {
      // Enter en un bullet vacío: primero lo desindenta un nivel y, en el
      // Enter siguiente, crea un hermano en ese nivel. Así se puede salir de
      // una jerarquía sin usar Shift+Tab, como en outliners.
      const res = enterAtEnd(
        page.blocks,
        blockId,
        getHost().getEnterOutdentedBlockId() === blockId
      );
      if (res) {
        page.blocks = res.newTree;
        getHost().setEnterOutdentedBlockId(res.outdented ? blockId : null);
        getHost().setCursorState(res.newBlockId
          ? { blockId: res.newBlockId, offset: 0 }
          : { blockId, offset: 0 });
        getHost().savePage(page);
        getHost().renderBlocks();
      }
    } else {
      getHost().setEnterOutdentedBlockId(null);
      const res = splitBlock(page.blocks, blockId, offset);
      if (res) {
        page.blocks = res.newTree;
        getHost().setCursorState({ blockId: res.newBlockId, offset: 0 });
        getHost().savePage(page);
        getHost().renderBlocks();
      }
    }
    return;
  }

  // 1. Mover a la derecha con Alt + Flecha Derecha
  if (e.key === "ArrowRight" && e.altKey) {
    e.preventDefault();
    const newTree = indentBlock(page.blocks, blockId);
    if (newTree) {
      page.blocks = newTree;
      getHost().setCursorState({ blockId, offset });
      getHost().savePage(page);
      getHost().renderBlocks();
    }
    return;
  }

 // 1b. Mover a la izquierda con Alt + Flecha Izquierda (simétrico de Alt+→).
 if (e.key === "ArrowLeft" && e.altKey) {
   e.preventDefault();
   const newTree = outdentBlock(page.blocks, blockId);
   if (newTree) {
     page.blocks = newTree;
     getHost().setCursorState({ blockId, offset });
     getHost().savePage(page);
     getHost().renderBlocks();
   }
   return;
 }

 // 2. Mover a la derecha con TAB simple (evalúa key o code)
if (matchesShortcut(e, "indent")) {
  e.preventDefault();
  const newTree = indentBlock(page.blocks, blockId);
  if (newTree) {
    page.blocks = newTree;
    getHost().setCursorState({ blockId, offset });
    getHost().savePage(page);
    getHost().renderBlocks();
  }
  return;
}

// 3. Mover a la izquierda con Shift + TAB (evalúa key o code)
if (matchesShortcut(e, "outdent")) {
  e.preventDefault();
  const newTree = outdentBlock(page.blocks, blockId);
  if (newTree) {
    page.blocks = newTree;
    getHost().setCursorState({ blockId, offset });
    getHost().savePage(page);
    getHost().renderBlocks();
  }
  return;
}

  if (matchesShortcut(e, "mergePrevious") && offset === 0) {
    const res = deleteOrMergeBlock(page.blocks, blockId);
    if (res) {
      e.preventDefault();
      page.blocks = res.newTree;
      getHost().setCursorState(res.targetFocusId
        ? { blockId: res.targetFocusId, offset: res.cursorOffset }
        : null);
      getHost().savePage(page);
      getHost().renderBlocks();
    }
    return;
  }

  if (e.key === "ArrowUp" && offset === 0) {
    const flat = getFlatVisibleBlocks(page.blocks);
    const idx = flat.findIndex((b) => b.id === blockId);
    if (idx > 0) {
      e.preventDefault();
      const prev = flat[idx - 1];
      const prevEl = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${prev.id}"]`
      );
      if (prevEl) {
        prevEl.focus();
        setCaretOffset(prevEl, serializeEditorContent(prevEl).length);
      }
    }
  } else if (e.key === "ArrowDown" && offset >= textLen) {
    const flat = getFlatVisibleBlocks(page.blocks);
    const idx = flat.findIndex((b) => b.id === blockId);
    if (idx >= 0 && idx < flat.length - 1) {
      e.preventDefault();
      const next = flat[idx + 1];
      const nextEl = root.querySelector<HTMLElement>(
        `.block-editor[data-id="${next.id}"]`
      );
      if (nextEl) {
        nextEl.focus();
        setCaretOffset(nextEl, 0);
      }
    }
  }
}

const pendingEditorHydrations = new Set<string>();

/**
 * FASE 4: el arranque de metadatos y el historial de navegación pueden dejar
 * `getHost().getCurrentPage()` con `blocksLoaded === false`. `renderEditor` es sincrónico, así
 * que la nota se vería vacía hasta que otra acción forzara un repintado.
 * Rehidratamos en segundo plano y volvemos a pintar cuando llegan los bloques.
 */
function hydrateEditorPageIfNeeded(): void {
  if (!isTauri() || getHost().getCurrentPage().blocksLoaded !== false) return;
  const page = getHost().getCurrentPage();
  if (pendingEditorHydrations.has(page.id)) return;
  pendingEditorHydrations.add(page.id);
  void getHost()
    .ensurePageLoaded(page)
    .then((loaded) => {
      // Solo repintar si el usuario sigue en la misma nota y la lectura trajo
      // los bloques; si falló, no reintentamos en bucle.
      if (getHost().getCurrentPage().id === page.id && loaded.blocksLoaded !== false) {
        if (getHost().getCurrentPage() !== loaded) getHost().setCurrentPage(loaded);
        getHost().renderEditor();
      }
    })
    .catch((error: unknown) => {
      console.error("No se pudo rehidratar la nota abierta:", error);
    })
    .finally(() => {
      pendingEditorHydrations.delete(page.id);
    });
}

export function renderEditor() {
  hydrateEditorPageIfNeeded();
  // Establecer la línea base del historial de deshacer para esta nota.
  getHost().getDocumentHistory().seed(getHost().getCurrentPage().id, getHost().getCurrentPage().blocks, getHost().getCurrentPage().title);
  // No pisar la edición del título que el usuario pueda tener en curso.
  if (document.activeElement !== getHost().getPageTitleHeading()) {
    getHost().getPageTitleHeading().innerText = getHost().getCurrentPage().title;
    getHost().setLastValidPageTitle(getHost().getCurrentPage().title);
  }
  getHost().setHeadbarTitle(getHost().getCurrentPage().title);
  getHost().getPagePropertiesContainer().replaceChildren();
  const frontmatter = getHost().getCurrentPage().frontmatter || [];
  const configuredTypes = getHost().getPropertyTypes?.();
  const parseRows = (source: readonly string[] | undefined): PropertyRow[] =>
    propertyRowsFromYaml(editableAllPagesYaml(source).split("\n"), configuredTypes);
  {
    // El panel está siempre presente: con la nota vacía muestra el editor
    // listo para añadir la primera propiedad.
    const properties = document.createElement("details");
    properties.className = "page-properties";
    const summary = document.createElement("summary");
    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.classList.add("page-properties-icon");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("fill", "none");
    icon.setAttribute("stroke", "currentColor");
    icon.setAttribute("stroke-width", "1.8");
    icon.setAttribute("stroke-linecap", "round");
    icon.setAttribute("aria-hidden", "true");
    const iconPaths = ["M4 6h5m4 0h7", "M4 12h9m4 0h3", "M4 18h2m4 0h10"];
    for (const pathData of iconPaths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pathData);
      icon.appendChild(path);
    }
    for (const [cx, cy] of [[11, 6], [15, 12], [8, 18]] as const) {
      const knob = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      knob.setAttribute("cx", String(cx));
      knob.setAttribute("cy", String(cy));
      knob.setAttribute("r", "1.6");
      icon.appendChild(knob);
    }
    const label = document.createElement("span");
    label.className = "page-properties-label";
    label.textContent = translate("Propiedades");
    summary.append(icon, label);
    const status = document.createElement("p");
    status.className = "page-properties-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    status.textContent = translate("Se guarda al salir del campo");

    const rowsContainer = document.createElement("div");
    rowsContainer.className = "page-properties-rows";
    let rows: PropertyRow[] = parseRows(frontmatter);
    let dirty = false;

    const renderRows = (): void => {
      rowsContainer.replaceChildren();
      rows.forEach((row, index) => {
        const rowEl = document.createElement("div");
        rowEl.className = "property-row";
        rowEl.dataset.index = String(index);

        const keyInput = document.createElement("input");
        keyInput.type = "text";
        keyInput.className = "property-row-key";
        keyInput.value = row.key;
        keyInput.placeholder = translate("Propiedad");
        keyInput.setAttribute("aria-label", translate("Propiedad"));
        keyInput.addEventListener("input", () => {
          row.key = keyInput.value;
          dirty = true;
        });

        const valueControl = document.createElement("input");
        const valueSlot = document.createElement("div");
        valueSlot.className = "property-row-value-wrap";
        valueSlot.appendChild(valueControl);
        if (row.type === "checkbox") {
          valueControl.type = "checkbox";
          valueControl.className = "property-row-checkbox";
          valueControl.checked = isCheckboxChecked(row.value);
          valueControl.setAttribute("aria-label", `${row.key}: ${row.value || "no"}`);
          valueControl.addEventListener("change", () => {
            row.value = checkboxValue(valueControl.checked);
            dirty = true;
          });
        } else {
          valueControl.type = "text";
          valueControl.className = "property-row-value";
          valueControl.value = row.value;
          valueControl.placeholder = translate("Valor");
          valueControl.setAttribute("aria-label", translate("Valor"));
          valueControl.setAttribute("role", "combobox");
          valueControl.setAttribute("aria-autocomplete", "list");
          valueControl.setAttribute("aria-expanded", "false");

          // Sugerencias de valor: valores ya usados para esa propiedad en la
          // bóveda, acotadas a 8 y con prefijo primero (búsqueda incremental).
          const suggestions = document.createElement("div");
          suggestions.className = "property-row-suggestions";
          suggestions.setAttribute("role", "listbox");
          suggestions.hidden = true;
          valueSlot.appendChild(suggestions);
          let activeSuggestion = -1;
          const closeSuggestions = (): void => {
            suggestions.hidden = true;
            activeSuggestion = -1;
            valueControl.setAttribute("aria-expanded", "false");
          };
          const renderSuggestions = (): void => {
            const matches = getHost().propertyValueSuggestions(row.key, valueControl.value);
            suggestions.replaceChildren();
            activeSuggestion = -1;
            if (matches.length === 0) {
              closeSuggestions();
              return;
            }
            matches.forEach((candidate) => {
              const option = document.createElement("button");
              option.type = "button";
              option.className = "property-row-suggestion";
              option.textContent = candidate;
              option.setAttribute("role", "option");
              option.addEventListener("pointerdown", (event) => event.preventDefault());
              option.addEventListener("click", () => {
                valueControl.value = candidate;
                row.value = candidate;
                dirty = true;
                closeSuggestions();
                valueControl.focus();
              });
              suggestions.appendChild(option);
            });
            suggestions.hidden = false;
            valueControl.setAttribute("aria-expanded", "true");
          };
          valueControl.addEventListener("input", () => {
            row.value = valueControl.value;
            dirty = true;
            renderSuggestions();
          });
          valueControl.addEventListener("focus", renderSuggestions);
          valueControl.addEventListener("blur", () => {
            // Cierre inmediato: las opciones usan pointerdown+preventDefault,
            // así que hacer clic en una sugerencia no dispara este blur.
            closeSuggestions();
          });
          valueControl.addEventListener("keydown", (event) => {
            const options = [
              ...suggestions.querySelectorAll<HTMLButtonElement>(".property-row-suggestion"),
            ];
            if (suggestions.hidden || options.length === 0) {
              if (event.key === "Escape") closeSuggestions();
              return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const delta = event.key === "ArrowDown" ? 1 : -1;
              activeSuggestion = (activeSuggestion + delta + options.length) % options.length;
              options.forEach((option, index) =>
                option.classList.toggle("is-active", index === activeSuggestion)
              );
              options[activeSuggestion].scrollIntoView({ block: "nearest" });
            } else if (event.key === "Enter" || event.key === "Tab") {
              if (activeSuggestion < 0) return;
              event.preventDefault();
              options[activeSuggestion].click();
            } else if (event.key === "Escape") {
              closeSuggestions();
            }
          });
        }

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "property-row-remove";
        remove.textContent = "×";
        remove.title = translate("Quitar propiedad");
        remove.setAttribute("aria-label", `${translate("Quitar propiedad")}: ${row.key || index + 1}`);
        remove.addEventListener("click", () => {
          rows.splice(index, 1);
          dirty = true;
          renderRows();
        });

        rowEl.append(keyInput, valueSlot, remove);
        rowsContainer.appendChild(rowEl);
      });

      const add = document.createElement("button");
      add.type = "button";
      add.className = "property-row-add";
      add.textContent = `+ ${translate("Añadir propiedad")}`;
      add.addEventListener("click", () => {
        rows.push({ key: "", value: "", type: "text" });
        renderRows();
        const keys = rowsContainer.querySelectorAll<HTMLInputElement>(".property-row-key");
        keys[keys.length - 1]?.focus();
      });
      rowsContainer.appendChild(add);
    };

    const saveRows = async (): Promise<void> => {
      if (!dirty) return;
      const currentRows = rows.filter((row) => row.key.trim() !== "");
      let lines: string[];
      try {
        lines = normalizeAllPagesYaml(
          mergePropertyRowsIntoYaml(
            editableAllPagesYaml(getHost().getCurrentPage().frontmatter).split("\n"),
            currentRows
          ).join("\n")
        );
      } catch (error) {
        status.classList.add("is-error");
        status.textContent = `${translate("El YAML no es válido.")} ${
          error instanceof Error ? error.message : ""
        }`.trim();
        return;
      }
      dirty = false;
      status.classList.remove("is-error");
      status.textContent = translate("Guardando...");
      const previous = getHost().getCurrentPage().frontmatter;
      getHost().getCurrentPage().frontmatter = writePinnedToFrontmatter(
        lines,
        getHost().getCurrentPage().pinned,
        getHost().getCurrentPage().pinnedAt
      );
      try {
        await getHost().savePage(getHost().getCurrentPage(), true);
        status.textContent = translate("Propiedades guardadas.");
      } catch (error) {
        getHost().getCurrentPage().frontmatter = previous;
        dirty = true;
        console.error("No se pudieron guardar las propiedades:", error);
        status.classList.add("is-error");
        status.textContent = translate("No se pudieron guardar las propiedades YAML.");
      }
    };

    rowsContainer.addEventListener("focusout", (event) => {
      if (event.relatedTarget instanceof Node && rowsContainer.contains(event.relatedTarget)) {
        return;
      }
      void saveRows();
    });
    rowsContainer.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void saveRows();
      } else if (event.key === "Escape") {
        rows = parseRows(getHost().getCurrentPage().frontmatter);
        dirty = false;
        renderRows();
      }
    });
    properties.addEventListener("toggle", () => {
      // Al abrir con la nota vacía se inserta la primera fila y se enfoca:
      // el usuario no tiene que buscar ningún botón extra.
      if (properties.open && rows.length === 0) {
        rows.push({ key: "", value: "", type: "text" });
        renderRows();
        rowsContainer.querySelector<HTMLInputElement>(".property-row-key")?.focus();
      }
    });

    renderRows();
    // En los diarios las propiedades son los campos de los hábitos: se abren
    // desplegadas para editarlas sin un clic extra.
    if (getHost().getCurrentPage()?.isJournal && rows.length > 0) {
      properties.open = true;
    }
    properties.append(summary, rowsContainer, status);
    getHost().getPagePropertiesContainer().appendChild(properties);
  }
  getHost().renderBlocks();
  scheduleRenderBacklinks();
  getHost().getReferencePaneController().refreshGraphForCurrentPage();
  getHost().getNoteScrollNav()?.refresh();
  // Si la barra de búsqueda interna está abierta, sus coincidencias dependen
  // del contenido de la nota: recalcularlas al abrir otra página (T20).
  getHost().getNoteFind().refresh();
}

