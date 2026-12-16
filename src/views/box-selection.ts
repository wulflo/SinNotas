/**
 * Selección por caja de bullets en Desktop: arrastre desde el fondo del lienzo
 * o desde el texto (solo arrastre vertical), recorte visual de la caja,
 * auto-scroll y estado del puntero compartido con el resto del editor.
 *
 * Se extrajo de `desktop.ts` con un `Host` para los contenedores del editor.
 */
import {
  clearBulletSelection,
  getBulletSelection,
  getBulletSelectionAnchorId,
  refreshBulletSelection,
  selectBulletRange,
  setBulletSelection,
  setBulletSelectionAnchorId,
  toggleBulletSelection,
} from "./bullet-selection";

export interface BoxSelectionHost {
  getBlocksContainer(): HTMLElement;
  getCurrentView(): string;
  findScrollableAncestor(root: HTMLElement | null): HTMLElement | null;
}

let host: BoxSelectionHost | null = null;

function getHost(): BoxSelectionHost {
  if (!host) throw new Error("box-selection: falta configureBoxSelection()");
  return host;
}

export function configureBoxSelection(next: BoxSelectionHost): void {
  host = next;
  installSelectionSurfaces();
}

/** Descarta un gesto pendiente de selección (lo usa el arrastre de bloques). */
export function resetPointerSelection(): void {
  pendingTextDragSelection = null;
  pendingBoxSelection = null;
  boxSelectionStart = null;
  pointerSelectionActive = false;
}
let pointerSelectionActive = false;
let boxSelectionStart: { x: number; y: number } | null = null;
let boxSelectionRoot: HTMLElement | null = null;
let boxSelectionScrollRoot: HTMLElement | null = null;
let boxSelectionPointer: { x: number; y: number } | null = null;
let boxSelectionScrollFrame: number | null = null;
let pendingBoxSelection: { x: number; y: number; root: HTMLElement } | null = null;
/** Arrastre vertical que empieza sobre el texto de un bullet: puede convertirse
 * en selección por caja sin romper el clic normal ni la selección de texto. */
let pendingTextDragSelection: { x: number; y: number; root: HTMLElement } | null = null;
let boxSelectionOverlay: HTMLDivElement | null = null;

function getBoxSelectionOverlay(): HTMLDivElement {
  if (boxSelectionOverlay) return boxSelectionOverlay;
  boxSelectionOverlay = document.createElement("div");
  boxSelectionOverlay.className = "bullet-selection-box";
  boxSelectionOverlay.hidden = true;
  document.body.appendChild(boxSelectionOverlay);
  return boxSelectionOverlay;
}
function beginBoxSelection(event: PointerEvent, root: HTMLElement): void {
  // Redimensionar un panel no debe iniciar la selección por caja del editor.
  if (
    document.body.classList.contains("reference-resizing") ||
    document.body.classList.contains("sidebar-resizing")
  ) {
    return;
  }
  clearBulletSelection();
  window.getSelection()?.removeAllRanges();
  boxSelectionRoot = root;
  boxSelectionScrollRoot = getHost().findScrollableAncestor(root);
  boxSelectionStart = { x: event.clientX, y: event.clientY };
  pendingBoxSelection = null;
  const overlay = getBoxSelectionOverlay();
  overlay.hidden = false;
  overlay.style.left = `${event.clientX}px`;
  overlay.style.top = `${event.clientY}px`;
  overlay.style.width = "0";
  overlay.style.height = "0";
  pointerSelectionActive = true;
  document.body.classList.add("is-bullet-selecting");
  event.preventDefault();
}

function installBlockSelectionHandler(root: HTMLElement): void {
  root.addEventListener("pointerdown", (event: PointerEvent) => {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    if (event.target === root && !event.shiftKey) {
      beginBoxSelection(event, root);
      return;
    }
    const row = event.target.closest<HTMLElement>(".block-row");
    const item = row?.closest<HTMLElement>(".block-item");
    const id = item?.dataset.id;
    if (!row || !id) return;
    if (event.target.closest(".collapse-toggle, .block-properties")) return;
    const targetIsHandle = !!event.target.closest(".block-bullet-handle");
    const targetIsEditorOrBullet = event.target.closest(".block-editor, .bullet-dot, .block-bullet-handle");
    if (targetIsHandle) {
      // El tirador es superficie de arrastre: no puede iniciar selección por
      // caja. Un clic simple selecciona el bullet y conserva la selección
      // múltiple si ya estaba incluido, para poder arrastrar el grupo.
      if (event.shiftKey) {
        selectBulletRange(getBulletSelectionAnchorId() || id, id);
      } else if (event.ctrlKey || event.metaKey) {
        toggleBulletSelection(id);
      } else if (!getBulletSelection().includes(id)) {
        clearBulletSelection();
        setBulletSelection([id]);
        setBulletSelectionAnchorId(id);
        refreshBulletSelection();
      }
      return;
    }
    if (targetIsEditorOrBullet && !event.shiftKey) {
      // Un arrastre vertical sobre el texto se convertirá en selección por caja
      // (con auto-scroll). Un clic o un arrastre horizontal conserva el caret y
      // la selección de texto nativa.
      if (event.target.closest(".block-editor")) {
        pendingTextDragSelection = { x: event.clientX, y: event.clientY, root };
      }
      return;
    }
    if (event.shiftKey) {
      selectBulletRange(getBulletSelectionAnchorId() || id, id);
    } else if (event.ctrlKey || event.metaKey) {
      toggleBulletSelection(id);
    } else {
      clearBulletSelection();
      setBulletSelectionAnchorId(id);
      setBulletSelection([id]);
      refreshBulletSelection();
    }
    if (!event.target.closest(".block-editor")) {
      item.querySelector<HTMLElement>(":scope > .block-row .block-editor")?.focus();
    }
    pointerSelectionActive = true;
    // Un arrastre que empieza en el fondo de una fila también puede convertirse
    // en selección por caja: así no hace falta acertar en un hueco de la fila.
    if (!targetIsEditorOrBullet && !event.shiftKey) {
      pendingBoxSelection = { x: event.clientX, y: event.clientY, root };
      document.body.classList.add("is-bullet-selecting");
    }
  });
}

function installSelectionSurfaces(): void {
  installBlockSelectionHandler(getHost().getBlocksContainer());
  const journalsContainer = document.getElementById("journals-container");
  if (journalsContainer) installBlockSelectionHandler(journalsContainer);

  // Zona vacía alrededor de los bullets (debajo del último, márgenes del lienzo).
  // Al arrastrar desde aquí se dibuja la caja de selección aunque el puntero no
  // empiece exactamente sobre el contenedor de bloques.
  [document.querySelector<HTMLElement>("#view-editor .content-scroll"),
    document.querySelector<HTMLElement>("#view-journals .content-scroll")].forEach((scrollRoot) => {
    if (!scrollRoot) return;
    scrollRoot.addEventListener("pointerdown", (event: PointerEvent) => {
      if (event.button !== 0 || !(event.target instanceof Element)) return;
      const view = scrollRoot.closest<HTMLElement>(".view-panel");
      if (!view || !view.classList.contains("active-view")) return;
      if (
        event.target.closest(
          ".block-row, .block-editor, .bullet-dot, .collapse-toggle, .block-properties, " +
            ".page-title-row, .page-properties-container, .references-panel, .journal-calendar, " +
            ".journal-date-badge, button, a, input, textarea, select, [contenteditable='true']"
        )
      ) {
        return;
      }
      const root = getHost().getCurrentView() === "journals"
        ? document.getElementById("journals-container")
        : getHost().getBlocksContainer();
      if (root) beginBoxSelection(event, root);
    });
  });
}

/** Actualiza la caja y la selección con la posición actual del puntero. */
function applyBoxSelection(x: number, y: number): void {
  if (!boxSelectionStart) return;
  const left = Math.min(boxSelectionStart.x, x);
  const top = Math.min(boxSelectionStart.y, y);
  const width = Math.abs(x - boxSelectionStart.x);
  const height = Math.abs(y - boxSelectionStart.y);
  const root = boxSelectionRoot ?? getHost().getBlocksContainer();
  const scrollRoot = boxSelectionScrollRoot ?? getHost().findScrollableAncestor(root);
  const overlay = getBoxSelectionOverlay();
  // El rectángulo de selección puede anclarse arriba del área visible al
  // hacer scroll. Para que la caja no tape el encabezado ni la barra lateral,
  // se recorta solo su representación visual; la selección real conserva el
  // rectángulo completo.
  let overlayTop = top;
  let overlayHeight = height;
  if (scrollRoot) {
    const bounds = scrollRoot.getBoundingClientRect();
    const visibleTop = Math.max(top, bounds.top);
    const visibleBottom = Math.min(top + height, bounds.bottom);
    overlayTop = visibleTop;
    overlayHeight = Math.max(0, visibleBottom - visibleTop);
  }
  overlay.style.left = `${left}px`;
  overlay.style.top = `${overlayTop}px`;
  overlay.style.width = `${width}px`;
  overlay.style.height = `${overlayHeight}px`;

  const selectionRect = new DOMRect(left, top, width, height);
  const selected: string[] = [];
  root.querySelectorAll<HTMLElement>(".block-item[data-id]").forEach((item) => {
    if (!item.offsetParent) return;
    const row = item.querySelector<HTMLElement>(":scope > .block-row");
    const id = item.dataset.id;
    if (!row || !id) return;
    const rect = row.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    if (
      rect.right >= selectionRect.left &&
      rect.left <= selectionRect.right &&
      rect.bottom >= selectionRect.top &&
      rect.top <= selectionRect.bottom
    ) selected.push(id);
  });
  setBulletSelection(selected);
  refreshBulletSelection();
}
/**
 * Desplaza el lienzo cuando el puntero se acerca al borde durante una
 * selección por caja, para poder abarcar bullets fuera de la vista.
 */
function scheduleBoxAutoScroll(): void {
  if (boxSelectionScrollFrame !== null) return;
  const step = () => {
    boxSelectionScrollFrame = null;
    if (!pointerSelectionActive || !boxSelectionStart || !boxSelectionPointer) return;
    const root = boxSelectionRoot ?? getHost().getBlocksContainer();
    const scrollRoot = boxSelectionScrollRoot ?? getHost().findScrollableAncestor(root);
    if (!scrollRoot) return;
    const rect = scrollRoot.getBoundingClientRect();
    const edge = 48;
    let delta = 0;
    if (boxSelectionPointer.y > rect.bottom - edge) {
      delta = Math.min(28, Math.ceil((boxSelectionPointer.y - (rect.bottom - edge)) / 2) + 4);
    } else if (boxSelectionPointer.y < rect.top + edge) {
      delta = -Math.min(28, Math.ceil(((rect.top + edge) - boxSelectionPointer.y) / 2) + 4);
    }
    if (delta === 0) return;
    const previous = scrollRoot.scrollTop;
    scrollRoot.scrollTop = previous + delta;
    const scrolled = scrollRoot.scrollTop - previous;
    if (scrolled === 0) return;
    // El ancla de la selección vive en el contenido, no en la pantalla: al
    // desplazar el lienzo, la caja sigue cubriendo los bullets que ya han
    // pasado por el puntero en lugar de quedarse solo con los visibles.
    boxSelectionStart.y -= scrolled;
    applyBoxSelection(boxSelectionPointer.x, boxSelectionPointer.y);
    boxSelectionScrollFrame = requestAnimationFrame(step);
  };
  boxSelectionScrollFrame = requestAnimationFrame(step);
}

window.addEventListener("pointermove", (event: PointerEvent) => {
  if (pendingTextDragSelection) {
    const dx = event.clientX - pendingTextDragSelection.x;
    const dy = event.clientY - pendingTextDragSelection.y;
    if (Math.hypot(dx, dy) < 8) return;
    // Solo los arrastres claramente verticales seleccionan bullets. Los
    // horizontales siguen sirviendo para seleccionar texto dentro del bullet.
    if (Math.abs(dy) < Math.abs(dx) * 1.15) {
      pendingTextDragSelection = null;
      return;
    }
    const pending = pendingTextDragSelection;
    pendingTextDragSelection = null;
    clearBulletSelection();
    window.getSelection()?.removeAllRanges();
    boxSelectionRoot = pending.root;
    boxSelectionScrollRoot = getHost().findScrollableAncestor(pending.root);
    boxSelectionStart = { x: pending.x, y: pending.y };
    boxSelectionPointer = { x: event.clientX, y: event.clientY };
    pendingBoxSelection = null;
    pointerSelectionActive = true;
    document.body.classList.add("is-bullet-selecting");
    getBoxSelectionOverlay().hidden = false;
    applyBoxSelection(event.clientX, event.clientY);
    scheduleBoxAutoScroll();
    return;
  }

  if (!pointerSelectionActive) return;
  if (pendingBoxSelection) {
    const dx = event.clientX - pendingBoxSelection.x;
    const dy = event.clientY - pendingBoxSelection.y;
    if (Math.hypot(dx, dy) < 5) return;
    const pending = pendingBoxSelection;
    pendingBoxSelection = null;
    boxSelectionRoot = pending.root;
    boxSelectionScrollRoot = getHost().findScrollableAncestor(pending.root);
    boxSelectionStart = { x: pending.x, y: pending.y };
    window.getSelection()?.removeAllRanges();
    document.body.classList.add("is-bullet-selecting");
    getBoxSelectionOverlay().hidden = false;
  }
  if (boxSelectionStart) {
    boxSelectionPointer = { x: event.clientX, y: event.clientY };
    applyBoxSelection(event.clientX, event.clientY);
    scheduleBoxAutoScroll();
    return;
  }
  const item = document.elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>(".block-item[data-id]");
  const id = item?.dataset.id;
  const anchorId = getBulletSelectionAnchorId();
  if (id && anchorId) {
    selectBulletRange(anchorId, id);
  }
});

function finishPointerSelection(): void {
  pointerSelectionActive = false;
  pendingBoxSelection = null;
  pendingTextDragSelection = null;
  boxSelectionStart = null;
  boxSelectionRoot = null;
  boxSelectionScrollRoot = null;
  boxSelectionPointer = null;
  if (boxSelectionScrollFrame !== null) {
    cancelAnimationFrame(boxSelectionScrollFrame);
    boxSelectionScrollFrame = null;
  }
  document.body.classList.remove("is-bullet-selecting");
  if (boxSelectionOverlay) boxSelectionOverlay.hidden = true;
}

window.addEventListener("pointerup", finishPointerSelection);
window.addEventListener("pointercancel", finishPointerSelection);

// Mientras se seleccionan bullets, no permitir que el navegador reinicie una
// selección de texto nativa (por ejemplo, al arrastrar desde el texto).
document.addEventListener("selectstart", (event) => {
  if (pointerSelectionActive || boxSelectionStart) event.preventDefault();
});
