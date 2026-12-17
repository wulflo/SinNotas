/** Estado visual de las opciones de idioma de la hoja de Ajustes Mobile. */
import { currentLanguage, type LanguagePreference } from "../i18n";

/** Idiomas cuyas traducciones aún no revisó un hablante nativo. */
const TRANSLATION_WARNING_LANGUAGES: ReadonlySet<string> = new Set(["ko", "zh", "hi"]);

/** ¿Toca mostrar el aviso de calidad de traducción para ese idioma? */
export function showsTranslationWarning(language: string = currentLanguage()): boolean {
  return TRANSLATION_WARNING_LANGUAGES.has(language);
}

/** Ajusta la visibilidad del aviso de traducción dentro de `root`. */
export function syncLanguageNotice(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>("[data-language-notice]").forEach((notice) => {
    notice.hidden = !showsTranslationWarning();
  });
}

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
  syncLanguageNotice(root);
}
