/**
 * Barra de scroll nativa teñida con el acento actual (solo en Tauri).
 */
import { invoke, isTauri } from "@tauri-apps/api/core";

let frame = 0;

/**
 * Aplica el acento a la scrollbar del WebView nativo. Se agrupa en un frame
 * para que encadenar tema + acento no dispare dos invocaciones.
 */
export function syncNativeScrollbarTheme(): void {
  if (!isTauri() || frame !== 0) return;
  frame = window.requestAnimationFrame(() => {
    frame = 0;
    // Se lee en el frame siguiente: los atributos `data-*` ya están aplicados
    // y `--ls-accent` contiene el valor resuelto del acento elegido.
    const accent = getComputedStyle(document.documentElement)
      .getPropertyValue("--ls-accent")
      .trim();
    if (!accent) return;
    void invoke("set_native_scrollbar_style", { accent }).catch(() => {
      // El CSS sigue funcionando aunque GTK no acepte el color.
    });
  });
}
