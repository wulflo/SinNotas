import { onLanguageChange, translate } from "../i18n";
import { showToast } from "../ui/toast";
import {
  SHORTCUT_DEFINITIONS,
  SHORTCUT_GROUPS,
  assignBinding,
  formatShortcut,
  getBinding,
  normalizeShortcutEvent,
  resetBinding,
  type EditableShortcutId,
  type ShortcutDefinition,
} from "../shortcuts";

const shortcutsModalOverlay = document.getElementById("shortcuts-modal-overlay") as HTMLElement;

let capturingShortcutId: EditableShortcutId | null = null;

/** Lista de atajos del modal (secciones + combinaciones vigentes). */
export function renderShortcutModal(): void {
  const list = shortcutsModalOverlay.querySelector("#shortcuts-modal-list");
  if (!list) return;
  list.replaceChildren();
  for (const group of SHORTCUT_GROUPS) {
    const definitions = SHORTCUT_DEFINITIONS.filter((definition) => definition.group === group.id);
    if (definitions.length === 0) continue;
    const section = document.createElement("section");
    section.className = "shortcuts-group";
    const title = document.createElement("h3");
    title.className = "shortcuts-group-title";
    title.textContent = translate(group.label);
    section.appendChild(title);
    for (const definition of definitions) {
      const row = document.createElement("div");
      row.className = "shortcut-row";
      const label = document.createElement("span");
      label.textContent = translate(definition.label);
      const kbd = document.createElement("kbd");
      kbd.textContent = formatShortcut(getBinding(definition.id));
      row.append(label, kbd);
      section.appendChild(row);
    }
    list.appendChild(section);
  }
  const note = document.createElement("p");
  note.className = "shortcuts-note";
  note.textContent = translate(
    "El salto de línea con Shift+Enter y las combinaciones alternativas (Alt+←/→, Backspace para borrar, Ctrl/Cmd+Shift+Z) son fijas del editor. El resto se puede cambiar en Ajustes → Atajos."
  );
  const ratingNote = document.createElement("p");
  ratingNote.className = "shortcuts-note";
  ratingNote.textContent = translate(
    "Las teclas de calificación se configuran en Ajustes → Flashcards."
  );
  list.append(note, ratingNote);
}

export function refreshShortcutModalBindings(): void {
  renderShortcutModal();
}

export function renderShortcutSettings(): void {
  // Se busca en cada llamada: switchSettingsTab() también se ejecuta durante
  // la inicialización del módulo, antes de declarar el estado de captura.
  const list = document.getElementById("shortcuts-settings-list");
  if (!list) return;
  list.replaceChildren();

  const appendRow = (definition: ShortcutDefinition, target: HTMLElement): void => {
    const row = document.createElement("div");
    row.className = "settings-row";

    const label = document.createElement("label");
    label.textContent = translate(definition.label);

    const actions = document.createElement("div");
    actions.className = "shortcut-binding-actions";

    const bindingButton = document.createElement("button");
    bindingButton.type = "button";
    bindingButton.className = "font-option-btn shortcut-binding-btn";
    bindingButton.dataset.shortcutId = definition.id;
    const isCapturing = capturingShortcutId === definition.id;
    if (isCapturing) bindingButton.classList.add("is-capturing");
    bindingButton.textContent = isCapturing
      ? translate("Pulsa una combinación de teclas...")
      : formatShortcut(getBinding(definition.id));
    bindingButton.addEventListener("click", () => {
      capturingShortcutId = definition.id;
      renderShortcutSettings();
    });

    actions.append(bindingButton);

    // Solo se ofrece restaurar cuando el atajo difiere del valor de fábrica.
    if (getBinding(definition.id) !== definition.defaultBinding) {
      const resetButton = document.createElement("button");
      resetButton.type = "button";
      resetButton.className = "btn-icon";
      resetButton.innerHTML =
        '<svg class="shortcut-reset-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 3v6h6"/></svg>';
      resetButton.setAttribute(
        "aria-label",
        `${translate("Restablecer atajo")}: ${translate(definition.label)}`
      );
      resetButton.addEventListener("click", () => {
        resetBinding(definition.id);
        capturingShortcutId = null;
        renderShortcutSettings();
        refreshShortcutModalBindings();
        showToast(translate("Atajo restablecido."));
      });
      actions.append(resetButton);
    }

    row.append(label, actions);
    target.append(row);
  };

  // Por secciones, en el mismo orden que el modal de atajos.
  for (const group of SHORTCUT_GROUPS) {
    const definitions = SHORTCUT_DEFINITIONS.filter((definition) => definition.group === group.id);
    if (definitions.length === 0) continue;
    const section = document.createElement("div");
    section.className = "shortcut-group";
    const heading = document.createElement("div");
    heading.className = "settings-section-title shortcut-group-heading";
    heading.textContent = translate(group.label);
    const rows = document.createElement("div");
    rows.className = "shortcut-group-rows";
    section.append(heading, rows);
    list.append(section);
    definitions.forEach((definition) => appendRow(definition, rows));
  }
}

// Captura en fase capture: la combinación que se está asignando no debe
// ejecutar su acción mientras se graba.
window.addEventListener("keydown", (event) => {
  if (!capturingShortcutId) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") {
    capturingShortcutId = null;
    renderShortcutSettings();
    return;
  }
  const result = assignBinding(capturingShortcutId, normalizeShortcutEvent(event, true));
  if (!result.ok) {
    const reasonKey = result.reason === "duplicate"
      ? "Ese atajo ya está en uso por"
      : result.reason === "reserved"
        ? "Ese atajo está reservado por"
        : "Combinación no válida para este atajo.";
    const conflict = result.conflictLabel ? ` ${translate(result.conflictLabel)}` : "";
    showToast(`${translate(reasonKey)}${conflict}`);
    return;
  }
  capturingShortcutId = null;
  renderShortcutSettings();
  refreshShortcutModalBindings();
  showToast(translate("Atajo guardado."));
}, true);

onLanguageChange(() => {
  renderShortcutSettings();
  refreshShortcutModalBindings();
});
