/**
 * Apertura y cierre animados de menús flotantes: alterna `display` y las
 * clases de animación, con retardo de cierre según el movimiento reducido.
 */
export const MENU_CLOSE_MS = 150;
export const OVERLAY_CLOSE_MS = 160;
const displayMenuCloseTimers = new WeakMap<HTMLElement, number>();

/** Devuelve 0 cuando el usuario pidió reducir el movimiento. */
export function motionDuration(duration: number): number {
  if (typeof window.matchMedia !== "function") return duration;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duration;
}

/** Reinicia una animación CSS aunque el elemento ya la hubiera ejecutado. */
export function replayAnimation(element: HTMLElement, className: string): void {
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

export function openDisplayMenu(element: HTMLElement, display: "flex" | "block"): void {
  const pending = displayMenuCloseTimers.get(element);
  if (pending !== undefined) {
    window.clearTimeout(pending);
    displayMenuCloseTimers.delete(element);
  }
  element.classList.remove("is-menu-closing");
  element.style.display = display;
  replayAnimation(element, "is-menu-opening");
}

export function closeDisplayMenu(element: HTMLElement | null): void {
  if (!element || element.style.display === "none" || displayMenuCloseTimers.has(element)) return;
  element.classList.remove("is-menu-opening");
  element.classList.add("is-menu-closing");
  const finish = () => {
    displayMenuCloseTimers.delete(element);
    element.classList.remove("is-menu-closing");
    element.style.display = "none";
  };
  const delay = motionDuration(MENU_CLOSE_MS);
  if (delay === 0) {
    finish();
    return;
  }
  displayMenuCloseTimers.set(element, window.setTimeout(finish, delay));
}
