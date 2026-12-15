/** Estado visual de las opciones de idioma de la hoja de Ajustes Mobile. */
import type { LanguagePreference } from "../i18n";

/** Marca la opción activa en los botones `[data-action="set-lang"]`. */
export function markActiveLanguageOption(
  root: ParentNode,
  preference: LanguagePreference
): void {
  root.querySelectorAll<HTMLButtonElement>("[data-action='set-lang']").forEach((button) => {
    const selected = button.dataset.lang === preference;
    button.classList.toggle("is-active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}
