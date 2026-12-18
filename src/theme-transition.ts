/**
 * Cambio de tema visual o de color de acento sin jank.
 *
 * La hoja global anima `background-color`, `border-color` y `color` en TODOS
 * los elementos: al cambiar `data-theme`/`data-accent` miles de transiciones
 * arrancan a la vez y el WebView parece congelarse. Aquí se apagan mientras se
 * aplican los atributos y, si el WebView soporta View Transitions (Chromium),
 * el cambio se pinta como un crossfade corto en vez de una avalancha de
 * recálculos. Sin soporte (WebKitGTK) o con movimiento reducido, el cambio es
 * directo.
 */
export function applyThemeChange(apply: () => void): void {
  const root = document.documentElement;
  const doc = document as Document & {
    startViewTransition?: (callback: () => void) => { finished: Promise<void> };
  };
  const reduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  root.classList.add("theme-switching");
  const finish = (): void => root.classList.remove("theme-switching");

  if (!reduced && typeof doc.startViewTransition === "function") {
    const transition = doc.startViewTransition(apply);
    void transition.finished.then(finish, finish);
    return;
  }

  apply();
  // Un único recálculo con las transiciones apagadas y se reactivan.
  void root.offsetWidth;
  requestAnimationFrame(() => requestAnimationFrame(finish));
}
