/**
 * Selector de callouts: lista los tipos (integrados + creados por el usuario),
 * permite filtrarlos e insertarlos y crear uno nuevo eligiendo nombre, icono
 * vectorial y color. Se monta en `document.body` para quedar sobre cualquier
 * modal.
 */
import { translate } from "../i18n";
import { statusIcon } from "../ui/status-icons";
import {
  CALLOUT_COLORS,
  CALLOUT_ICONS,
  allCallouts,
  createCallout,
  createCalloutIcon,
  deleteCustomCallout,
  type CalloutDefinition,
} from "./callouts";

export interface CalloutPickerHost {
  /** Inserta el callout en el bloque objetivo. */
  onInsert(callout: CalloutDefinition): void;
  /** Presente solo si el bloque objetivo ya tiene un callout. */
  onRemove?: () => void;
}

export function openCalloutPicker(host: CalloutPickerHost): void {
  document.querySelector(".callout-picker-overlay")?.remove();

  const overlay = document.createElement("div");
  overlay.className = "m3-scrim callout-picker-overlay";
  const panel = document.createElement("div");
  panel.className = "settings-dropdown-menu m3-surface callout-picker";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "callout-picker-title");

  const header = document.createElement("div");
  header.className = "settings-dialog-header";
  const title = document.createElement("h2");
  title.className = "m3-dialog-title";
  title.id = "callout-picker-title";
  title.textContent = translate("Insertar callout");
  const closeButton = document.createElement("button");
  closeButton.className = "btn-icon";
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", translate("Cerrar"));
  closeButton.className = "btn-icon dialog-close";
  closeButton.appendChild(statusIcon("close"));
  header.append(title, closeButton);

  const body = document.createElement("div");
  body.className = "callout-picker-body";
  const search = document.createElement("input");
  search.type = "search";
  search.className = "callout-picker-search";
  search.placeholder = translate("Buscar callout…");
  search.setAttribute("aria-label", translate("Buscar callout…"));
  const grid = document.createElement("div");
  grid.className = "callout-picker-grid";
  body.append(search, grid);

  const footer = document.createElement("div");
  footer.className = "settings-dialog-actions callout-picker-actions";
  const newButton = document.createElement("button");
  newButton.className = "font-option-btn";
  newButton.type = "button";
  newButton.textContent = translate("Nuevo callout");
  footer.appendChild(newButton);
  const removeButton = document.createElement("button");
  removeButton.className = "font-option-btn";
  removeButton.type = "button";
  removeButton.textContent = translate("Quitar callout");
  removeButton.hidden = !host.onRemove;
  removeButton.addEventListener("click", () => {
    host.onRemove?.();
    close();
  });
  footer.appendChild(removeButton);

  // ---- Formulario de creación ----
  const creator = document.createElement("div");
  creator.className = "callout-creator";
  creator.hidden = true;

  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.maxLength = 60;
  nameInput.placeholder = translate("Nombre del callout");
  nameInput.setAttribute("aria-label", translate("Nombre del callout"));

  const iconLabel = document.createElement("span");
  iconLabel.className = "callout-creator-label";
  iconLabel.textContent = translate("Icono");
  const iconGrid = document.createElement("div");
  iconGrid.className = "callout-icon-grid";

  const colorLabel = document.createElement("span");
  colorLabel.className = "callout-creator-label";
  colorLabel.textContent = translate("Color");
  const colorRow = document.createElement("div");
  colorRow.className = "callout-color-row";
  const colorInput = document.createElement("input");
  colorInput.type = "color";
  colorInput.value = CALLOUT_COLORS[0];
  colorInput.setAttribute("aria-label", translate("Color"));

  const error = document.createElement("p");
  error.className = "callout-creator-error";
  error.hidden = true;

  const saveButton = document.createElement("button");
  saveButton.className = "btn-primary";
  saveButton.type = "button";
  saveButton.textContent = translate("Crear callout");

  creator.append(nameInput, iconLabel, iconGrid, colorLabel, colorRow, error, saveButton);
  panel.append(header, body, creator, footer);
  overlay.appendChild(panel);

  let selectedIcon = CALLOUT_ICONS[0].id;
  let selectedColor = CALLOUT_COLORS[0];
  const colorButtons: HTMLButtonElement[] = [];

  const syncColorButtons = (): void => {
    colorButtons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.color === selectedColor));
    });
    colorInput.value = selectedColor;
  };

  for (const icon of CALLOUT_ICONS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "callout-icon-option";
    button.dataset.icon = icon.id;
    button.setAttribute("aria-label", icon.id);
    button.setAttribute("aria-pressed", String(icon.id === selectedIcon));
    button.appendChild(createCalloutIcon(icon.id, 20));
    button.addEventListener("click", () => {
      selectedIcon = icon.id;
      iconGrid.querySelectorAll<HTMLButtonElement>(".callout-icon-option").forEach((option) => {
        option.setAttribute("aria-pressed", String(option.dataset.icon === selectedIcon));
      });
    });
    iconGrid.appendChild(button);
  }
  for (const color of CALLOUT_COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "callout-color-option";
    button.dataset.color = color;
    button.style.setProperty("--callout-color", color);
    button.setAttribute("aria-label", color);
    button.addEventListener("click", () => {
      selectedColor = color;
      syncColorButtons();
    });
    colorButtons.push(button);
    colorRow.appendChild(button);
  }
  colorRow.appendChild(colorInput);
  colorInput.addEventListener("input", () => {
    selectedColor = colorInput.value;
    syncColorButtons();
  });

  const renderGrid = (): void => {
    const query = search.value.trim().toLocaleLowerCase();
    const matches = allCallouts().filter(
      (callout) => !query || callout.name.toLocaleLowerCase().includes(query)
    );
    grid.replaceChildren();
    if (matches.length === 0) {
      const empty = document.createElement("p");
      empty.className = "callout-picker-empty";
      empty.textContent = translate("No se encontraron callouts.");
      grid.appendChild(empty);
      return;
    }
    for (const callout of matches) {
      const wrap = document.createElement("div");
      wrap.className = "callout-option-wrap";
      const option = document.createElement("button");
      option.type = "button";
      option.className = "callout-option";
      option.dataset.callout = callout.id;
      option.style.setProperty("--callout-color", callout.color);
      const icon = document.createElement("span");
      icon.className = "callout-option-icon";
      icon.appendChild(createCalloutIcon(callout.icon, 18));
      const name = document.createElement("span");
      name.className = "callout-option-name";
      name.textContent = callout.name;
      option.append(icon, name);
      option.addEventListener("click", () => {
        host.onInsert(callout);
        close();
      });
      wrap.appendChild(option);
      if (!callout.builtin) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "callout-option-remove";
        remove.setAttribute("aria-label", translate("Eliminar callout"));
        remove.title = translate("Eliminar callout");
        remove.textContent = "×";
        remove.addEventListener("click", () => {
          deleteCustomCallout(callout.id);
          renderGrid();
        });
        wrap.appendChild(remove);
      }
      grid.appendChild(wrap);
    }
  };

  const close = (): void => {
    document.removeEventListener("keydown", onKeydown, true);
    overlay.remove();
  };
  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  document.addEventListener("keydown", onKeydown, true);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  closeButton.addEventListener("click", close);
  search.addEventListener("input", renderGrid);
  newButton.addEventListener("click", () => {
    creator.hidden = !creator.hidden;
    if (!creator.hidden) nameInput.focus({ preventScroll: true });
  });
  saveButton.addEventListener("click", () => {
    const created = createCallout({
      name: nameInput.value,
      icon: selectedIcon,
      color: selectedColor,
    });
    if (!created) {
      error.textContent = translate("Escribe un nombre de callout válido.");
      error.hidden = false;
      nameInput.focus({ preventScroll: true });
      return;
    }
    error.hidden = true;
    host.onInsert(created);
    close();
  });

  renderGrid();
  syncColorButtons();
  document.body.appendChild(overlay);
  search.focus({ preventScroll: true });
}
