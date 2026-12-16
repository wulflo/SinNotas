/**
 * Selección múltiple de bullets del editor: estado de la selección, refresco
 * del DOM y acciones de copiar, cortar, borrar e indentar.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la página, el guardado, el
 * render y el portapapeles.
 */
import {
  findNodeLocation,
  getFlatVisibleBlocks,
  getSelectedBlockRoots,
  indentBlocks,
  outdentBlocks,
  removeBlocks,
} from "../editor/tree-engine";
import type { BlockNode, CursorState, PageData } from "../types";

export interface BulletSelectionHost {
  getCurrentPage(): PageData;
  getSelectionPage(): PageData;
  savePage(page: PageData): Promise<void>;
  renderBlocks(): void;
  getEditorRoots(): HTMLElement[];
  serializeBlockSubtree(block: BlockNode): string;
  writeClipboard(text: string): Promise<void>;
  showToast(message: string): void;
  getCursorState(): CursorState | null;
  setCursorState(state: CursorState | null): void;
}

let host: BulletSelectionHost | null = null;

function getHost(): BulletSelectionHost {
  if (!host) throw new Error("bullet-selection: falta configureBulletSelection()");
  return host;
}

export function configureBulletSelection(next: BulletSelectionHost): void {
  host = next;
}

let selectedBulletIds: string[] = [];
let bulletSelectionAnchorId: string | null = null;

export function getBulletSelection(): string[] {
  return selectedBulletIds;
}

export function setBulletSelection(ids: string[]): void {
  selectedBulletIds = ids;
}

export function getBulletSelectionAnchorId(): string | null {
  return bulletSelectionAnchorId;
}

export function setBulletSelectionAnchorId(id: string | null): void {
  bulletSelectionAnchorId = id;
}

export function refreshBulletSelection(): void {
  const selected = new Set(selectedBulletIds);
  getHost().getEditorRoots().forEach((root) => {
    root.querySelectorAll<HTMLElement>(".block-item[data-id]").forEach((item) => {
      const isSelected = selected.has(item.dataset.id || "");
      item.classList.toggle("is-selected", isSelected);
      item.querySelector<HTMLElement>(":scope > .block-row")?.classList.toggle("is-selected", isSelected);
    });
  });
}

export function clearBulletSelection(): void {
  selectedBulletIds = [];
  bulletSelectionAnchorId = null;
  refreshBulletSelection();
}

export function selectBulletRange(
  anchorId: string,
  focusId: string,
  extend = false,
  page: PageData = getHost().getCurrentPage()
): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  const anchorIndex = visible.findIndex((block) => block.id === anchorId);
  const focusIndex = visible.findIndex((block) => block.id === focusId);
  if (anchorIndex < 0 || focusIndex < 0) return;
  if (!extend) bulletSelectionAnchorId = anchorId;
  const start = Math.min(anchorIndex, focusIndex);
  const end = Math.max(anchorIndex, focusIndex);
  const selected = new Set(extend ? selectedBulletIds : []);
  visible.slice(start, end + 1).forEach((block) => selected.add(block.id));
  selectedBulletIds = visible.filter((block) => selected.has(block.id)).map((block) => block.id);
  refreshBulletSelection();
}

/** Ctrl/Cmd+clic alterna un bullet en la selección sin borrar los demás. */
export function toggleBulletSelection(id: string, page: PageData = getHost().getCurrentPage()): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  const order = new Map(visible.map((block, index) => [block.id, index]));
  if (!order.has(id)) return;
  const index = selectedBulletIds.indexOf(id);
  if (index >= 0) {
    selectedBulletIds = selectedBulletIds.filter((selected) => selected !== id);
  } else {
    selectedBulletIds = [...selectedBulletIds, id].sort(
      (left, right) => (order.get(left) ?? 0) - (order.get(right) ?? 0)
    );
  }
  bulletSelectionAnchorId = id;
  refreshBulletSelection();
}

export async function copySelectedBullets(page: PageData = getHost().getSelectionPage()): Promise<boolean> {
  const h = getHost();
  const roots = getSelectedBlockRoots(page.blocks, new Set(selectedBulletIds));
  if (roots.length === 0) return false;
  const text = roots.map((block) => h.serializeBlockSubtree(block)).filter(Boolean).join("\n");
  if (!text) return false;
  try {
    await h.writeClipboard(text);
    h.showToast("Bullets copiados al portapapeles.");
    return true;
  } catch (error) {
    console.error("No se pudieron copiar los bullets seleccionados:", error);
    h.showToast("No se pudieron copiar los bullets seleccionados.");
    return false;
  }
}

export async function cutSelectedBullets(page: PageData = getHost().getSelectionPage()): Promise<void> {
  if (await copySelectedBullets(page) && selectedBulletIds.length > 0) {
    await deleteSelectedBullets(page);
  }
}

export async function deleteSelectedBullets(page: PageData = getHost().getSelectionPage()): Promise<void> {
  const h = getHost();
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return;
  const previousTree = page.blocks;
  const previousFlat = getFlatVisibleBlocks(previousTree);
  const firstSelectedIndex = previousFlat.findIndex((block) => ids.has(block.id));
  const nextFocus = previousFlat.slice(firstSelectedIndex + 1).find((block) => !ids.has(block.id)) ||
    [...previousFlat.slice(0, firstSelectedIndex)].reverse().find((block) => !ids.has(block.id));
  const nextTree = removeBlocks(previousTree, ids);
  page.blocks = nextTree;
  selectedBulletIds = [];
  bulletSelectionAnchorId = null;
  h.setCursorState(nextFocus && findNodeLocation(nextTree, nextFocus.id)
    ? { blockId: nextFocus.id, offset: 0 }
    : { blockId: nextTree[0].id, offset: 0 });
  try {
    await h.savePage(page);
    h.renderBlocks();
  } catch (error) {
    console.error("No se pudieron eliminar los bullets seleccionados:", error);
    page.blocks = previousTree;
    h.setCursorState(null);
    h.renderBlocks();
    void h.savePage(page).catch((restoreError: unknown) => {
      console.error("No se pudo persistir el árbol restaurado de bullets:", restoreError);
    });
    h.showToast("No se pudieron eliminar los bullets seleccionados.");
  }
}

/** Indenta todos los bullets seleccionados un nivel (Tab con selección múltiple). */
export function indentSelectedBullets(page: PageData = getHost().getSelectionPage()): boolean {
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return false;
  const newTree = indentBlocks(page.blocks, ids);
  if (!newTree) return false;
  page.blocks = newTree;
  void getHost().savePage(page);
  getHost().renderBlocks();
  return true;
}

/** Desindenta todos los bullets seleccionados un nivel (Shift+Tab con selección múltiple). */
export function outdentSelectedBullets(page: PageData = getHost().getSelectionPage()): boolean {
  const ids = new Set(selectedBulletIds);
  if (ids.size === 0) return false;
  const newTree = outdentBlocks(page.blocks, ids);
  if (!newTree) return false;
  page.blocks = newTree;
  void getHost().savePage(page);
  getHost().renderBlocks();
  return true;
}

/** Selecciona todos los bullets visibles de una página. */
export function selectAllBullets(page: PageData = getHost().getCurrentPage()): void {
  const visible = getFlatVisibleBlocks(page.blocks);
  if (visible.length === 0) return;
  selectedBulletIds = visible.map((block) => block.id);
  bulletSelectionAnchorId = visible[0].id;
  refreshBulletSelection();
}
