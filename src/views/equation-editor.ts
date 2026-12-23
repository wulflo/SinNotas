/**
 * Editor gráfico de ecuaciones (Desktop).
 *
 * Modal con lienzo KaTeX, paleta por categorías y campo LaTeX editable. La
 * lógica del árbol vive en `src/editor/equation-model.ts` y el catálogo en
 * `src/editor/equation-catalog.ts`; aquí solo hay DOM y estado de la UI.
 *
 * Seguridad: el LaTeX del usuario se pinta con `katex.render` (API DOM, sin
 * innerHTML propio) y `trust` solo permite `\htmlData` para resaltar el hueco
 * activo; el resto de comandos peligrosos queda bloqueado.
 */
import katex from "katex";
import { translate } from "../i18n";
import { statusIcon } from "../ui/status-icons";
import {
  EQUATION_CATALOG,
  type EquationCategoryId,
  type EquationPaletteEntry,
} from "../editor/equation-catalog";
import {
  commitEquation,
  createEquationHistory,
  createEquationState,
  deleteBackwardEquation,
  insertEquationSymbol,
  insertEquationTemplate,
  moveEquationSlot,
  redoEquation,
  serializeEquation,
  toggleEquationItemSelection,
  undoEquation,
  wrapEquationSelection,
  type EquationHistory,
  type EquationMode,
} from "../editor/equation-model";
import { parseEquationLatex } from "../editor/equation-parse";

export interface EquationEditorOptions {
  /** LaTeX existente (edición) o vacío. */
  initialLatex?: string;
  initialMode?: EquationMode;
  /** Recibe el LaTeX final y el modo elegido. */
  onInsert?(latex: string, mode: EquationMode): void;
}

const MODE_STORAGE_KEY = "sinnotas-equation-mode";
const RECENT_STORAGE_KEY = "sinnotas-equation-recent";
const RECENT_MAX = 12;

function readStoredMode(): EquationMode {
  try {
    return localStorage.getItem(MODE_STORAGE_KEY) === "block" ? "block" : "inline";
  } catch {
    return "inline";
  }
}

function readRecents(): EquationPaletteEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is EquationPaletteEntry =>
          !!item &&
          typeof item === "object" &&
          typeof (item as EquationPaletteEntry).name === "string" &&
          typeof (item as EquationPaletteEntry).latex === "string"
      )
      .slice(0, RECENT_MAX);
  } catch {
    return [];
  }
}

function pushRecent(entry: EquationPaletteEntry): void {
  const next = [entry, ...readRecents().filter((item) => item.latex !== entry.latex)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Sin localStorage la paleta sigue funcionando.
  }
}

/** KaTeX solo confía en `\htmlData` (resaltado del hueco activo). */
function trustHtmlData(context: { command: string }): boolean {
  return context.command === "\\htmlData";
}

const focusableSelector =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function openEquationEditor(options: EquationEditorOptions = {}): void {
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;

  let history: EquationHistory = createEquationHistory(
    createEquationState(options.initialLatex ?? "")
  );
  /** Si el usuario edita el LaTeX a mano, la paleta inserta texto. */
  let textMode = Boolean(options.initialLatex?.trim());
  let activeCategory: EquationCategoryId | "recent" = "structures";
  let searchQuery = "";
  let mode: EquationMode = options.initialMode ?? readStoredMode();

  /* ---------------- Estructura del modal ---------------- */
  const overlay = document.createElement("div");
  overlay.className = "equation-modal-overlay m3-scrim";

  const dialog = document.createElement("div");
  dialog.className = "equation-modal m3-surface";
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-modal", "true");
  dialog.setAttribute("aria-labelledby", "equation-modal-title");
  overlay.appendChild(dialog);

  const header = document.createElement("div");
  header.className = "equation-modal-header";
  const title = document.createElement("h2");
  title.className = "m3-dialog-title";
  title.id = "equation-modal-title";
  title.textContent = translate("Añadir ecuación");
  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "btn-icon equation-close dialog-close";
  closeButton.appendChild(statusIcon("close"));
  closeButton.title = translate("Cerrar");
  closeButton.setAttribute("aria-label", translate("Cerrar"));
  header.append(title, closeButton);
  dialog.appendChild(header);

  /* Lienzo */
  const canvasSection = document.createElement("div");
  canvasSection.className = "equation-canvas-section";
  const canvas = document.createElement("div");
  canvas.className = "equation-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("role", "math");
  canvas.setAttribute("aria-label", translate("Vista previa de la ecuación"));
  const canvasActions = document.createElement("div");
  canvasActions.className = "equation-canvas-actions";
  const createIcon = (paths: readonly string[]): SVGSVGElement => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    for (const d of paths) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      svg.appendChild(path);
    }
    return svg;
  };
  const undoButton = document.createElement("button");
  undoButton.type = "button";
  undoButton.className = "btn-icon";
  undoButton.appendChild(createIcon(["M4 9a9 9 0 1 1-1 5", "M4 4v5h5"]));
  undoButton.title = `${translate("Deshacer")} (Ctrl+Z)`;
  undoButton.setAttribute("aria-label", translate("Deshacer"));
  const redoButton = document.createElement("button");
  redoButton.type = "button";
  redoButton.className = "btn-icon";
  redoButton.appendChild(createIcon(["M20 9a9 9 0 1 0 1 5", "M20 4v5h-5"]));
  redoButton.title = `${translate("Rehacer")} (Ctrl+Y)`;
  redoButton.setAttribute("aria-label", translate("Rehacer"));
  const clearButton = document.createElement("button");
  clearButton.type = "button";
  clearButton.className = "font-option-btn";
  clearButton.textContent = translate("Limpiar");
  canvasActions.append(undoButton, redoButton, clearButton);
  const hint = document.createElement("p");
  hint.className = "equation-hint";
  hint.textContent = translate(
    "Tab o ←/→: mover entre huecos · Escribe letras o números · Shift+clic: seleccionar rango · Elige una estructura para envolverlo · Esc: cerrar"
  );
  // Ayuda y acciones comparten una sola línea horizontal.
  canvasActions.append(hint);
  canvasSection.append(canvas, canvasActions);
  dialog.appendChild(canvasSection);

  /* Cuerpo: rail + paleta */
  const body = document.createElement("div");
  body.className = "equation-body";
  const rail = document.createElement("div");
  rail.className = "equation-rail";
  rail.setAttribute("role", "group");
  rail.setAttribute("aria-label", translate("Categorías"));
  const palettePanel = document.createElement("div");
  palettePanel.className = "equation-palette-panel";

  const searchWrap = document.createElement("div");
  searchWrap.className = "equation-search";
  const searchIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  searchIcon.setAttribute("viewBox", "0 0 24 24");
  searchIcon.setAttribute("aria-hidden", "true");
  const searchCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  searchCircle.setAttribute("cx", "11");
  searchCircle.setAttribute("cy", "11");
  searchCircle.setAttribute("r", "7");
  const searchLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
  searchLine.setAttribute("x1", "21");
  searchLine.setAttribute("y1", "21");
  searchLine.setAttribute("x2", "16.65");
  searchLine.setAttribute("y2", "16.65");
  searchIcon.append(searchCircle, searchLine);
  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.placeholder = translate("Buscar símbolo");
  searchInput.setAttribute("aria-label", translate("Buscar símbolo"));
  searchWrap.append(searchIcon, searchInput);

  const palette = document.createElement("div");
  palette.className = "equation-palette";
  palette.setAttribute("role", "group");
  palettePanel.append(palette);
  body.append(rail, palettePanel);
  dialog.append(body);

  /* Campo LaTeX */
  const latexRow = document.createElement("div");
  latexRow.className = "equation-latex-row";
  const latexInput = document.createElement("textarea");
  latexInput.id = "equation-latex-input";
  latexInput.rows = 2;
  latexInput.setAttribute("rows", "2");
  latexInput.spellcheck = false;
  latexInput.autocomplete = "off";
  latexInput.placeholder = "\\frac{a}{b}";
  const latexError = document.createElement("span");
  latexError.className = "equation-latex-error";
  latexError.setAttribute("role", "alert");
  latexError.hidden = true;
  latexRow.append(latexInput, latexError);
  dialog.insertBefore(latexRow, body);

  /* Pie: modo + acciones */
  const footer = document.createElement("div");
  footer.className = "equation-footer";
  const modeGroup = document.createElement("div");
  modeGroup.className = "equation-mode";
  modeGroup.setAttribute("role", "radiogroup");
  modeGroup.setAttribute("aria-label", translate("Modo"));
  const makeMode = (value: EquationMode, label: string): HTMLLabelElement => {
    const wrapper = document.createElement("label");
    wrapper.className = "equation-mode-option";
    const radio = document.createElement("input");
    radio.type = "radio";
    radio.name = "equation-mode";
    radio.value = value;
    radio.checked = mode === value;
    radio.addEventListener("change", () => {
      if (!radio.checked) return;
      mode = value;
      try {
        localStorage.setItem(MODE_STORAGE_KEY, mode);
      } catch {
        // Preferencia no persistida: la sesión sigue.
      }
    });
    const text = document.createElement("span");
    text.textContent = label;
    wrapper.append(radio, text);
    return wrapper;
  };
  modeGroup.append(makeMode("inline", translate("En línea")), makeMode("block", translate("Bloque")));

  const footerActions = document.createElement("div");
  footerActions.className = "equation-footer-actions";
  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "font-option-btn";
  cancelButton.textContent = translate("Cancelar");
  const insertButton = document.createElement("button");
  insertButton.type = "button";
  insertButton.className = "btn-primary";
  insertButton.textContent = translate("Insertar");
  footerActions.append(cancelButton, insertButton);
  footer.append(modeGroup, searchWrap, footerActions);
  dialog.appendChild(footer);

  /* ---------------- Render ---------------- */
  const renderCanvas = (): void => {
    canvas.replaceChildren();
    if (textMode) {
      const latex = latexInput.value.trim();
      if (!latex) return;
      katex.render(latex, canvas, {
        displayMode: false,
        throwOnError: false,
        trust: trustHtmlData,
        strict: "ignore",
        maxSize: 500,
        maxExpand: 1000,
      });
      return;
    }
    const latex = serializeEquation(history.present, { forPreview: true });
    if (!latex) return;
    katex.render(`\\displaystyle ${latex}`, canvas, {
      displayMode: false,
      throwOnError: false,
      trust: trustHtmlData,
      strict: "ignore",
      maxSize: 500,
      maxExpand: 1000,
    });
  };

  /** ¿El foco está en un campo de texto (no en el lienzo)? */
  const focusInField = (): boolean => {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement &&
      (active.matches("input, textarea, select") || active.isContentEditable)
    );
  };

  /** Carácter escrito → LaTeX seguro para el modelo. */
  const typedLatex = (character: string): string => {
    const escaped: Record<string, string> = {
      "\\": "\\backslash",
      "%": "\\%",
      "&": "\\&",
      "#": "\\#",
      "_": "\\_",
      "$": "\\$",
      "{": "\\{",
      "}": "\\}",
      "~": "\\sim",
      "^": "\\wedge",
      "*": "\\ast",
      " ": "\\ ",
    };
    if (escaped[character]) return escaped[character];
    return /[a-zA-Z0-9+\-=()[\]|<>/:;!,.'"]/.test(character) ? character : "";
  };

  const validateLatex = (): void => {
    const latex = latexInput.value.trim();
    if (!latex) {
      latexError.hidden = true;
      insertButton.disabled = true;
      return;
    }
    try {
      katex.renderToString(latex, { throwOnError: true, trust: false, strict: "ignore" });
      latexError.hidden = true;
      insertButton.disabled = false;
    } catch (error) {
      latexError.hidden = false;
      latexError.textContent = error instanceof Error ? error.message : translate("LaTeX no válido");
      insertButton.disabled = true;
    }
  };

  const renderPalette = (): void => {
    palette.replaceChildren();
    const query = searchQuery.trim().toLocaleLowerCase();
    let entries: readonly EquationPaletteEntry[];
    if (query) {
      entries = EQUATION_CATALOG.flatMap((category) => category.entries).filter(
        (entry) =>
          entry.name.toLocaleLowerCase().includes(query) ||
          entry.latex.toLocaleLowerCase().includes(query)
      );
    } else if (activeCategory === "recent") {
      entries = readRecents();
    } else {
      entries =
        EQUATION_CATALOG.find((category) => category.id === activeCategory)?.entries ?? [];
    }
    if (entries.length === 0) {
      const empty = document.createElement("p");
      empty.className = "equation-palette-empty";
      empty.textContent = translate("Sin resultados");
      palette.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "equation-palette-button";
      button.dataset.latex = entry.latex;
      button.title = translate(entry.name);
      button.setAttribute("aria-label", translate(entry.name));
      try {
        katex.render(entry.latex.replace(/#\d+/g, "\\square"), button, {
          throwOnError: false,
          strict: "ignore",
        });
      } catch {
        button.textContent = entry.latex;
      }
      button.addEventListener("click", () => insertEntry(entry));
      palette.appendChild(button);
    }
  };

  const renderRail = (): void => {
    rail.replaceChildren();
    const labels = new Map<EquationCategoryId | "recent", string>([
      ["recent", translate("Recientes")],
      ...EQUATION_CATALOG.map((category) => [category.id, translate(category.name)] as const),
    ]);
    const order = [...labels.keys()];
    const cycle = (delta: 1 | -1): void => {
      const index = order.indexOf(activeCategory);
      activeCategory = order[(index + delta + order.length) % order.length];
      searchQuery = "";
      searchInput.value = "";
      renderRail();
      renderPalette();
    };
    const addArrow = (delta: 1 | -1, label: string, icon: string): void => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "equation-rail-arrow";
      button.setAttribute("aria-label", label);
      button.title = label;
      button.appendChild(createIcon([icon]));
      button.addEventListener("click", () => cycle(delta));
      rail.appendChild(button);
    };
    // Carrusel vertical: un solo rótulo visible con flechas para recorrer las
    // categorías; así el panel no reserva una columna alta y el lienzo y el
    // campo LaTeX ganan espacio.
    addArrow(-1, translate("Categoría anterior"), "m18 15-6-6-6 6");
    const current = document.createElement("div");
    current.className = "equation-rail-current";
    current.setAttribute("role", "status");
    current.setAttribute("aria-live", "polite");
    current.textContent = searchQuery ? translate("Búsqueda") : labels.get(activeCategory) ?? "";
    rail.appendChild(current);
    addArrow(1, translate("Categoría siguiente"), "m6 9 6 6 6-6");
  };

  const renderAll = (): void => {
    renderCanvas();
    renderRail();
    renderPalette();
    undoButton.disabled = history.past.length === 0;
    redoButton.disabled = history.future.length === 0;
  };

  /* ---------------- Acciones ---------------- */
  const applyHistory = (next: EquationHistory): void => {
    history = next;
    textMode = false;
    // El campo LaTeX es una vista del modelo: se sincroniza al editar gráfico.
    latexInput.value = serializeEquation(history.present);
    latexError.hidden = true;
    insertButton.disabled = false;
    validateLatex();
    renderAll();
  };

  const insertEntry = (entry: EquationPaletteEntry): void => {
    pushRecent(entry);
    if (textMode) {
      // Continúa gráficamente lo escrito como LaTeX: se parsea al modelo y se
      // inserta la plantilla en el hueco que resulte activo.
      const parsed = parseEquationLatex(latexInput.value);
      history = commitEquation(history, parsed.state);
    }
    const next = entry.latex.includes("#")
      ? (history.present.selection?.length
          ? wrapEquationSelection(history.present, entry.latex)
          : insertEquationTemplate(history.present, entry.latex))
      : insertEquationSymbol(history.present, entry.latex);
    applyHistory(commitEquation(history, next));
  };

  latexInput.addEventListener("input", () => {
    textMode = true;
    validateLatex();
    renderCanvas();
  });

  canvas.addEventListener("click", (event) => {
    if (textMode) return;
    const target = event.target instanceof Element ? event.target : null;
    // Un ítem se selecciona (Shift = rango) para envolverlo en una plantilla.
    const item = target?.closest<HTMLElement>("[data-eqitem]");
    const slot = target?.closest<HTMLElement>("[data-eqslot]");
    // Hueco anidado dentro de un ítem (fracción, raíz…): gana el hueco más
    // interno. Si no, el cuadrado vacío de un denominador seleccionaba la
    // plantilla que lo contiene en vez del propio hueco.
    if (slot && (!item || item.contains(slot))) {
      const slotId = slot.dataset.eqslot;
      if (!slotId) return;
      canvas.focus({ preventScroll: true });
      applyHistory(
        commitEquation(history, {
          ...history.present,
          activeSlotId: slotId,
          selection: undefined,
        })
      );
      return;
    }
    if (item?.dataset.eqitem) {
      canvas.focus({ preventScroll: true });
      if (event.shiftKey) {
        applyHistory(commitEquation(
          history,
          toggleEquationItemSelection(history.present, item.dataset.eqitem, true)
        ));
        return;
      }
      // Clic normal: posiciona el cursor en el hueco (el primero de la
      // plantilla si se pulsó una estructura) sin seleccionar el ítem. La
      // selección para envolver queda para Shift+clic, como anuncia la ayuda.
      const innerSlot = item.querySelector<HTMLElement>("[data-eqslot]");
      const targetSlot = innerSlot ?? item.closest<HTMLElement>("[data-eqslot]");
      const slotId = targetSlot?.dataset.eqslot;
      if (slotId) {
        applyHistory(commitEquation(history, {
          ...history.present,
          activeSlotId: slotId,
          selection: undefined,
        }));
      }
      return;
    }
  });

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderRail();
    renderPalette();
  });

  undoButton.addEventListener("click", () => applyHistory(undoEquation(history)));
  redoButton.addEventListener("click", () => applyHistory(redoEquation(history)));
  clearButton.addEventListener("click", () =>
    applyHistory(commitEquation(history, createEquationState()))
  );

  const close = (): void => {
    overlay.remove();
    document.removeEventListener("keydown", onDocumentKeydown, true);
    if (previousFocus?.isConnected) previousFocus.focus();
  };

  const insert = (): void => {
    const latex = textMode
      ? latexInput.value.trim()
      : serializeEquation(history.present);
    if (!latex) return;
    if (textMode) {
      try {
        katex.renderToString(latex, { throwOnError: true, trust: false, strict: "ignore" });
      } catch {
        return;
      }
    }
    options.onInsert?.(latex, mode);
    close();
  };

  const onDocumentKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      // Primero limpia la selección; si no hay, cierra.
      if (history.present.selection?.length) {
        applyHistory(commitEquation(history, { ...history.present, selection: undefined }));
      } else {
        close();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      insert();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      applyHistory(event.shiftKey ? redoEquation(history) : undoEquation(history));
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault();
      applyHistory(redoEquation(history));
      return;
    }
    if (!textMode && document.activeElement === canvas &&
      (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      applyHistory(commitEquation(
        history,
        moveEquationSlot(history.present, event.key === "ArrowRight" ? 1 : -1)
      ));
      return;
    }
    if (!textMode && event.key === "Tab" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      applyHistory(commitEquation(history, moveEquationSlot(history.present, event.shiftKey ? -1 : 1)));
      return;
    }
    if (!textMode && !focusInField()) {
      // Letras, números y símbolos tecleados entran en el hueco activo.
      if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const latex = typedLatex(event.key);
        if (latex) {
          event.preventDefault();
          applyHistory(commitEquation(history, insertEquationSymbol(history.present, latex)));
          return;
        }
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        applyHistory(commitEquation(history, deleteBackwardEquation(history.present)));
        return;
      }
    }
    if (event.key === "Tab") {
      // Foco atrapado dentro del diálogo.
      const focusables = [...dialog.querySelectorAll<HTMLElement>(focusableSelector)].filter(
        (element) => element.offsetParent !== null
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  closeButton.addEventListener("click", close);
  cancelButton.addEventListener("click", close);
  insertButton.addEventListener("click", insert);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  document.addEventListener("keydown", onDocumentKeydown, true);

  if (options.initialLatex?.trim()) {
    latexInput.value = options.initialLatex;
    insertButton.disabled = false;
    try {
      katex.renderToString(options.initialLatex, { throwOnError: true, trust: false, strict: "ignore" });
    } catch (error) {
      latexError.hidden = false;
      latexError.textContent = error instanceof Error ? error.message : translate("LaTeX no válido");
      insertButton.disabled = true;
    }
  }

  renderAll();
  document.body.appendChild(overlay);
  // En modo gráfico el foco va al lienzo para poder escribir en el hueco; al
  // editar una ecuación existente se prioriza su LaTeX.
  if (options.initialLatex?.trim()) latexInput.focus();
  else canvas.focus({ preventScroll: true });
}
