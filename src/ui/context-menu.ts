/** Utilidades de los menús contextuales flotantes. */

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Coloca un menú contextual junto al puntero sin salirse de la ventana:
 * se mantiene al menos a 10 px de cada borde.
 */
export function positionContextMenu(
  menu: HTMLElement,
  x: number,
  y: number,
  viewport: ViewportSize = { width: window.innerWidth, height: window.innerHeight }
): void {
  const menuWidth = menu.offsetWidth;
  const menuHeight = menu.offsetHeight;
  const clampedX = Math.max(10, Math.min(x, viewport.width - menuWidth - 10));
  const clampedY = Math.max(10, Math.min(y, viewport.height - menuHeight - 10));
  menu.style.left = `${clampedX}px`;
  menu.style.top = `${clampedY}px`;
}
