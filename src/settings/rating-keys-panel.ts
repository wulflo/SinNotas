/**
 * Teclas de calificación de Flashcards (Otra vez/Difícil/Bien/Fácil):
 * opciones de una sola tecla, restauración de lo guardado y persistencia al
 * cambiarlas. Se extrajo de `desktop.ts`.
 */
import { settingsElement } from "./settings-dom";
import { normalizeRatingKeys } from "../editor/rating-keys";
import { migrateSelect, syncCustomSelect } from "../views/custom-select";

let selects: HTMLSelectElement[] = [];

export function configureRatingKeysPanel(): void {
  selects = [
    settingsElement("flashcard-key-again") as HTMLSelectElement,
    settingsElement("flashcard-key-hard") as HTMLSelectElement,
    settingsElement("flashcard-key-good") as HTMLSelectElement,
    settingsElement("flashcard-key-easy") as HTMLSelectElement,
  ];

  selects.forEach((input) => {
    input.addEventListener("change", () => {
      const keys = normalizeRatingKeys(selects.map((select) => select.value));
      selects.forEach((field, index) => {
        field.value = keys[index];
        localStorage.setItem(`sinnotas-${field.id}`, keys[index]);
        // El select nativo está oculto tras el botón de CustomSelect: sin este
        // sync el botón conserva el valor anterior (o vacío).
        syncCustomSelect(field);
      });
    });
  });

  selects.forEach((select) => migrateSelect(select));
}

/** Rellena las opciones y restaura las teclas guardadas. */
export function initRatingKeys(): void {
  // Teclas como desplegables: una sola tecla por opción.
  // `event.key` de una sola tecla: dígitos, letras y puntuación (Shift ya
  // produce el carácter, p. ej. "!"); los modificadores solos no son válidos.
  const RATING_KEY_CHOICES = [
    ..."1234567890abcdefghijklmnopqrstuvwxyz",
    ..."!@#$%^&*()-_=+[]{};:'\",.<>/?.|~`",
  ];
  selects.forEach((select) => {
    select.replaceChildren(
      ...RATING_KEY_CHOICES.map((key) => {
        const option = document.createElement("option");
        option.value = key;
        option.textContent = key.toUpperCase();
        return option;
      })
    );
  });
  const ratingKeys = normalizeRatingKeys([
    localStorage.getItem("sinnotas-flashcard-key-again"),
    localStorage.getItem("sinnotas-flashcard-key-hard"),
    localStorage.getItem("sinnotas-flashcard-key-good"),
    localStorage.getItem("sinnotas-flashcard-key-easy"),
  ]);
  ratingKeys.forEach((key, index) => {
    const select = selects[index];
    // Un valor guardado fuera de la lista (p. ej. una tecla de puntuación) se conserva.
    if (![...select.options].some((option) => option.value === key)) {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = key.toUpperCase();
      select.prepend(option);
    }
    select.value = key;
    // Las opciones se crean después de migrar el select: el botón visible debe
    // releer el valor o se queda mostrando solo la flecha.
    syncCustomSelect(select);
  });
}

/** Teclas actuales en el orden Otra vez, Difícil, Bien, Fácil. */
export function getRatingKeys(): [string, string, string, string] {
  return [
    selects[0]?.value ?? "",
    selects[1]?.value ?? "",
    selects[2]?.value ?? "",
    selects[3]?.value ?? "",
  ];
}
