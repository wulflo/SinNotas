/**
 * Teclas que desplazan de verdad el contenedor de la nota. El atajo de
 * indentar (`Tab`/`Shift+Tab`) y la escritura normal NO son un scroll del
 * usuario: contarlos como tal cancelaba la restauración de `scrollTop`
 * después de `renderBlocksTree()` y producía un salto al indentar bullets
 * situados debajo de una imagen.
 */
const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

export function isUserScrollKey(event: KeyboardEvent): boolean {
  return SCROLL_KEYS.has(event.key);
}

export function scrollTopPreservingAnchor(
  previousScrollTop: number,
  previousAnchorTop: number | null,
  currentAnchorTop: number | null
): number {
  if (
    previousAnchorTop === null ||
    currentAnchorTop === null ||
    !Number.isFinite(previousAnchorTop) ||
    !Number.isFinite(currentAnchorTop)
  ) {
    return previousScrollTop;
  }
  return Math.max(0, previousScrollTop + currentAnchorTop - previousAnchorTop);
}
