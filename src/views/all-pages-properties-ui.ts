import type { PageData } from "../types";
import { translate } from "../i18n";
import { migrateSelect } from "./custom-select";
import {
  allPagesPropertyKeys,
  normalizeAllPagesPropertyFilters,
  pagePropertyValue,
  updateAllPagesYamlProperty,
  type AllPagesPropertyFilter,
  type AllPagesPropertyFilterLogic,
  type AllPagesPropertyFilterOperator,
} from "./all-pages-properties";

export interface AllPagesPropertiesUiHost {
  getPages(): PageData[];
  getPropertyColumns(): string[];
  addPropertyColumn(key: string): boolean;
  removePropertyColumn(key: string): void;
  refreshAllPagesView(): void;
  getPropertyFilters(): AllPagesPropertyFilter[];
  getPropertyFilterLogic(): AllPagesPropertyFilterLogic;
  setPropertyFilters(
    filters: AllPagesPropertyFilter[],
    logic: AllPagesPropertyFilterLogic
  ): void;
  savePageFrontmatter(
    pageId: string,
    expectedFrontmatter: string[],
    nextFrontmatter: string[]
  ): Promise<void>;
  notify(message: string): void;
}

let host: AllPagesPropertiesUiHost | null = null;
let activeModalClose: (() => void) | null = null;

const OPERATOR_LABELS: Record<AllPagesPropertyFilterOperator, string> = {
  equals: "Es igual a",
  "not-equals": "No es igual a",
  contains: "Contiene",
  "not-contains": "No contiene",
  "is-empty": "Está vacío",
  "is-not-empty": "No está vacío",
};

function makeElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeModal(
  title: string,
  description?: string,
  acceptLabel = translate("Guardar"),
  acceptType: "submit" | "button" = "submit"
): {
  overlay: HTMLDivElement;
  form: HTMLFormElement;
  body: HTMLDivElement;
  error: HTMLParagraphElement;
  close(): void;
} {
  activeModalClose?.();
  const previousFocus =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const overlay = makeElement("div", "all-pages-modal-overlay m3-scrim");
  const form = makeElement("form", "app-dialog m3-surface all-pages-modal");
  form.setAttribute("role", "dialog");
  form.setAttribute("aria-modal", "true");
  form.setAttribute("aria-labelledby", "all-pages-modal-title");

  const heading = makeElement("h2", "m3-dialog-title", title);
  heading.id = "all-pages-modal-title";
  form.appendChild(heading);
  if (description) {
    form.appendChild(makeElement("p", "all-pages-modal-description", description));
  }
  const body = makeElement("div", "all-pages-modal-body");
  form.appendChild(body);
  const error = makeElement("p", "all-pages-modal-error");
  error.setAttribute("role", "alert");
  error.hidden = true;
  form.appendChild(error);
  const actions = makeElement("div", "app-dialog-actions");
  const cancel = makeElement("button", "font-option-btn", translate("Cancelar"));
  cancel.type = "button";
  const accept = makeElement("button", "btn-primary", acceptLabel);
  accept.type = acceptType;
  actions.append(cancel, accept);
  form.appendChild(actions);
  overlay.appendChild(form);

  const close = (): void => {
    form.querySelectorAll<HTMLSelectElement>("select").forEach((select) => {
      migrateSelect(select)?.close();
    });
    overlay.remove();
    if (activeModalClose === close) activeModalClose = null;
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  };
  activeModalClose = close;
  if (acceptType === "button") accept.addEventListener("click", close);
  cancel.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  });
  form.addEventListener("submit", (event) => event.preventDefault());
  document.body.appendChild(overlay);

  return { overlay, form, body, error, close };
}

function makeLabeledSelect(
  id: string,
  labelText: string,
  options: Array<{ value: string; label: string }>
): { wrapper: HTMLDivElement; select: HTMLSelectElement } {
  const wrapper = makeElement("div", "all-pages-modal-field");
  const label = makeElement("label", undefined, labelText);
  label.htmlFor = id;
  const select = makeElement("select");
  select.id = id;
  options.forEach(({ value, label: text }) => {
    const option = makeElement("option", undefined, text);
    option.value = value;
    select.appendChild(option);
  });
  wrapper.append(label, select);
  return { wrapper, select };
}

function operatorLabel(operator: AllPagesPropertyFilterOperator): string {
  return translate(OPERATOR_LABELS[operator]);
}

function filterSummary(filter: AllPagesPropertyFilter): string {
  const value = ["is-empty", "is-not-empty"].includes(filter.operator)
    ? ""
    : ` ${filter.value}`;
  return `${filter.key} ${operatorLabel(filter.operator)}${value}`;
}

function renderActiveFilterList(
  list: HTMLDivElement,
  clearButton: HTMLButtonElement
): void {
  if (!host) return;
  list.replaceChildren();
  const filters = normalizeAllPagesPropertyFilters(host.getPropertyFilters());
  clearButton.hidden = filters.length === 0;
  filters.forEach((filter, index) => {
    const item = makeElement("div", "all-pages-property-filter-item");
    item.appendChild(
      makeElement("span", "all-pages-property-filter-item-label", filterSummary(filter))
    );
    const remove = makeElement("button", "font-option-btn", "×");
    remove.type = "button";
    remove.title = translate("Quitar filtro");
    remove.setAttribute("aria-label", `${translate("Quitar filtro")}: ${filter.key}`);
    remove.addEventListener("click", () => {
      const next = filters.filter((_, filterIndex) => filterIndex !== index);
      host?.setPropertyFilters(next, host.getPropertyFilterLogic());
      renderActiveFilterList(list, clearButton);
    });
    item.appendChild(remove);
    list.appendChild(item);
  });
}

function openPropertyFiltersDialog(): void {
  if (!host) return;
  const filters = normalizeAllPagesPropertyFilters(host.getPropertyFilters());
  const keySet = new Set([
    ...allPagesPropertyKeys(host.getPages()),
    ...host.getPropertyColumns(),
  ]);
  filters.forEach((filter) => keySet.add(filter.key));
  const keys = [...keySet].sort((left, right) =>
    left.localeCompare(right, undefined, { sensitivity: "base", numeric: true })
  );
  const { body, error } = makeModal(
    translate("Filtros"),
    undefined,
    translate("Listo"),
    "button"
  );

  const logicControl = makeLabeledSelect("all-pages-filter-logic", translate("Coincidir condiciones"), [
    { value: "and", label: translate("Todas las condiciones (AND)") },
    { value: "or", label: translate("Cualquiera de las condiciones (OR)") },
  ]);
  logicControl.select.value = host.getPropertyFilterLogic();
  body.appendChild(logicControl.wrapper);
  migrateSelect(logicControl.select);

  const filterList = makeElement("div", "all-pages-property-filter-list");
  body.appendChild(filterList);
  const clearButton = makeElement("button", "font-option-btn", translate("Limpiar filtros"));
  clearButton.type = "button";
  clearButton.addEventListener("click", () => {
    host?.setPropertyFilters([], host.getPropertyFilterLogic());
    renderActiveFilterList(filterList, clearButton);
  });
  body.appendChild(clearButton);
  renderActiveFilterList(filterList, clearButton);

  if (keys.length === 0) {
    body.appendChild(
      makeElement("p", "all-pages-modal-description", translate("No hay propiedades YAML en esta bóveda."))
    );
  } else {
    const builder = makeElement("div", "all-pages-filter-builder");
    const propertyControl = makeLabeledSelect(
      "all-pages-filter-property",
      translate("Propiedad"),
      keys.map((key) => ({ value: key, label: key }))
    );
    const operatorControl = makeLabeledSelect(
      "all-pages-filter-operator",
      translate("Operador"),
      (Object.keys(OPERATOR_LABELS) as AllPagesPropertyFilterOperator[]).map((operator) => ({
        value: operator,
        label: operatorLabel(operator),
      }))
    );
    const valueWrapper = makeElement("div", "all-pages-modal-field all-pages-filter-value-field");
    const valueInput = makeElement("input");
    valueInput.id = "all-pages-filter-value";
    valueInput.type = "text";
    const valueLabel = makeElement("label", undefined, translate("Valor"));
    valueLabel.htmlFor = valueInput.id;
    valueWrapper.append(valueLabel, valueInput);
    const addButton = makeElement("button", "btn-primary", translate("Añadir filtro"));
    addButton.type = "button";
    builder.append(
      propertyControl.wrapper,
      operatorControl.wrapper,
      valueWrapper,
      addButton
    );
    body.appendChild(builder);
    const propertySelect = propertyControl.select;
    const operatorSelect = operatorControl.select;
    const logicSelect = logicControl.select;
    migrateSelect(propertySelect);
    migrateSelect(operatorSelect);

    const syncValueVisibility = (): void => {
      const needsValue = operatorSelect.value !== "is-empty" &&
        operatorSelect.value !== "is-not-empty";
      valueWrapper.hidden = !needsValue;
      valueInput.required = needsValue;
    };
    operatorSelect.addEventListener("change", syncValueVisibility);
    syncValueVisibility();

    addButton.addEventListener("click", () => {
      error.hidden = true;
      const operator = operatorSelect.value as AllPagesPropertyFilterOperator;
      const value = valueInput.value.trim();
      if (!propertySelect.value || (operator !== "is-empty" && operator !== "is-not-empty" && !value)) {
        error.textContent = translate("Selecciona una propiedad y un valor para el filtro.");
        error.hidden = false;
        return;
      }
      const next = [
        ...host!.getPropertyFilters(),
        { key: propertySelect.value, operator, value },
      ];
      host!.setPropertyFilters(next, host!.getPropertyFilterLogic());
      valueInput.value = "";
      renderActiveFilterList(filterList, clearButton);
    });

    logicSelect.addEventListener("change", () => {
      const logic: AllPagesPropertyFilterLogic = logicSelect.value === "or" ? "or" : "and";
      host?.setPropertyFilters(host.getPropertyFilters(), logic);
      renderActiveFilterList(filterList, clearButton);
    });
  }

  migrateSelect(logicControl.select)?.root.focus({ preventScroll: true });
}

function openAddPropertyColumnDialog(): void {
  if (!host) return;
  const activeColumns = new Set(host.getPropertyColumns());
  const existingKeys = allPagesPropertyKeys(host.getPages())
    .filter((key) => !activeColumns.has(key));
  const { form, body, error, close } = makeModal(
    translate("Añadir propiedad"),
    translate("Busca una propiedad o escribe un nombre nuevo.")
  );

  const field = makeElement("div", "all-pages-modal-field");
  const label = makeElement("label", undefined, translate("Nombre de la propiedad"));
  const input = makeElement("input");
  input.id = "all-pages-new-property-name";
  input.type = "text";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.maxLength = 120;
  input.placeholder = translate("Buscar o crear propiedad");
  input.setAttribute("aria-label", translate("Nombre de la propiedad"));
  label.htmlFor = input.id;
  const suggestions = makeElement("div", "all-pages-property-suggestions");
  suggestions.id = "all-pages-property-suggestions";
  suggestions.hidden = true;
  input.setAttribute("aria-controls", suggestions.id);
  input.setAttribute("aria-expanded", "false");
  field.append(label, input, suggestions);
  body.appendChild(field);

  const renderSuggestions = (): void => {
    const query = input.value.trim().toLocaleLowerCase();
    const matches = query
      ? existingKeys
        .filter((key) => key.toLocaleLowerCase().includes(query))
        .slice(0, 8)
      : [];
    suggestions.replaceChildren();
    matches.forEach((key) => {
      const option = makeElement("button", "all-pages-property-suggestion", key);
      option.type = "button";
      option.addEventListener("click", () => {
        input.value = key;
        suggestions.replaceChildren();
        suggestions.hidden = true;
        input.setAttribute("aria-expanded", "false");
        input.focus({ preventScroll: true });
      });
      suggestions.appendChild(option);
    });
    suggestions.hidden = matches.length === 0;
    input.setAttribute("aria-expanded", String(matches.length > 0));
  };
  input.addEventListener("input", renderSuggestions);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    error.hidden = true;
    const key = input.value.trim();
    if (!key || /[\r\n]/.test(key)) {
      error.textContent = translate("Escribe un nombre de propiedad válido.");
      error.hidden = false;
      input.focus({ preventScroll: true });
      return;
    }
    if (!host?.addPropertyColumn(key)) {
      error.textContent = translate("Esta propiedad ya está en la tabla.");
      error.hidden = false;
      input.focus({ preventScroll: true });
      return;
    }
    close();
  });

  input.focus({ preventScroll: true });
}

function createPropertyCellButton(
  page: PageData,
  key: string,
  value: string | undefined
): HTMLButtonElement {
  const button = makeElement(
    "button",
    `all-pages-property-cell-button${value ? "" : " is-empty"}`,
    value || translate("Añadir valor")
  );
  button.type = "button";
  button.title = `${translate("Editar valor")}: ${key}`;
  button.setAttribute("aria-label", `${key}: ${value || translate("Añadir valor")}`);
  button.addEventListener("click", () => {
    if (!host) return;
    const expectedFrontmatter = [...(page.frontmatter || [])];
    const initialValue = pagePropertyValue(page, key);
    const input = makeElement("input", "all-pages-property-cell-input");
    input.type = "text";
    input.value = initialValue || "";
    input.setAttribute("aria-label", `${translate("Editar valor")}: ${key}`);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "false");
    const suggestions = makeElement("div", "all-pages-property-value-suggestions");
    suggestions.id = "all-pages-property-value-suggestions";
    suggestions.setAttribute("role", "listbox");
    suggestions.hidden = true;
    const cell = button.closest("td");
    if (!cell) return;
    cell.replaceChildren(input, suggestions);

    const availableValues = [...new Set(
      host.getPages()
        .filter((candidate) => candidate.id !== page.id)
        .map((candidate) => pagePropertyValue(candidate, key))
        .filter((value): value is string => Boolean(value?.trim()))
    )];
    let matchingValues: string[] = [];
    let activeSuggestion = -1;
    const closeSuggestions = (): void => {
      suggestions.hidden = true;
      suggestions.classList.remove("opens-upward");
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      activeSuggestion = -1;
    };
    const positionSuggestions = (): void => {
      const container = cell.closest<HTMLElement>(".table-view-container");
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const suggestionsRect = suggestions.getBoundingClientRect();
      const spaceBelow = containerRect.bottom - inputRect.bottom;
      const spaceAbove = inputRect.top - containerRect.top;
      suggestions.classList.toggle(
        "opens-upward",
        suggestionsRect.height > spaceBelow && spaceAbove > spaceBelow
      );
    };
    const selectSuggestion = (value: string): void => {
      input.value = value;
      closeSuggestions();
      input.focus({ preventScroll: true });
    };
    const renderSuggestions = (query: string): void => {
      const normalizedQuery = query.trim().toLocaleLowerCase();
      matchingValues = availableValues
        .filter((value) => !normalizedQuery ||
          value.toLocaleLowerCase().includes(normalizedQuery))
        .slice(0, 8);
      suggestions.replaceChildren();
      input.removeAttribute("aria-activedescendant");
      matchingValues.forEach((value, index) => {
        const option = makeElement("button", "all-pages-property-value-suggestion", value);
        option.id = `all-pages-property-value-suggestion-${index}`;
        option.type = "button";
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.addEventListener("pointerdown", (event) => event.preventDefault());
        option.addEventListener("click", () => selectSuggestion(value));
        suggestions.appendChild(option);
      });
      suggestions.hidden = matchingValues.length === 0;
      input.setAttribute("aria-expanded", String(matchingValues.length > 0));
      activeSuggestion = -1;
      if (matchingValues.length > 0) positionSuggestions();
      else suggestions.classList.remove("opens-upward");
    };
    input.setAttribute("aria-controls", suggestions.id);
    input.addEventListener("input", () => renderSuggestions(input.value));
    let finished = false;
    let saving = false;

    const restoreButton = (): void => {
      const currentPage = host?.getPages().find((item) => item.id === page.id) || page;
      cell.replaceChildren(
        createPropertyCellButton(currentPage, key, pagePropertyValue(currentPage, key))
      );
    };
    const cancel = (): void => {
      if (finished || saving) return;
      finished = true;
      restoreButton();
    };
    const commit = async (): Promise<void> => {
      if (finished || saving) return;
      const nextValue = input.value;
      if (nextValue === (initialValue || "") ||
        (!nextValue.trim() && initialValue === undefined)) {
        finished = true;
        restoreButton();
        return;
      }

      saving = true;
      input.disabled = true;
      try {
        const nextFrontmatter = updateAllPagesYamlProperty(
          expectedFrontmatter,
          key,
          nextValue
        );
        await host!.savePageFrontmatter(page.id, expectedFrontmatter, nextFrontmatter);
        finished = true;
        host?.refreshAllPagesView();
      } catch (saveError) {
        saving = false;
        input.disabled = false;
        input.setAttribute("aria-invalid", "true");
        host?.notify(
          saveError instanceof Error
            ? saveError.message
            : translate("No se pudieron guardar las propiedades YAML.")
        );
        input.focus({ preventScroll: true });
      }
    };

    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (!suggestions.hidden && activeSuggestion >= 0) {
          selectSuggestion(matchingValues[activeSuggestion]);
        } else {
          input.blur();
        }
      } else if (
        (event.key === "ArrowDown" || event.key === "ArrowUp") &&
        !suggestions.hidden
      ) {
        event.preventDefault();
        const direction = event.key === "ArrowDown" ? 1 : -1;
        if (activeSuggestion < 0) {
          activeSuggestion = direction > 0 ? 0 : matchingValues.length - 1;
        } else {
          activeSuggestion = (activeSuggestion + direction + matchingValues.length) %
            matchingValues.length;
        }
        suggestions.querySelectorAll<HTMLButtonElement>('[role="option"]')
          .forEach((option, index) => {
            const active = index === activeSuggestion;
            option.setAttribute("aria-selected", String(active));
            option.classList.toggle("is-active", active);
          });
        input.setAttribute(
          "aria-activedescendant",
          `all-pages-property-value-suggestion-${activeSuggestion}`
        );
      } else if (event.key === "Escape") {
        event.preventDefault();
        cancel();
      }
    });
    input.addEventListener("blur", () => {
      closeSuggestions();
      void commit();
    });
    input.focus({ preventScroll: true });
    input.select();
    renderSuggestions("");
  });
  return button;
}

export function createAllPagesPropertyCell(page: PageData, key: string): HTMLTableCellElement {
  const cell = makeElement("td", "all-pages-property-cell");
  cell.appendChild(createPropertyCellButton(page, key, pagePropertyValue(page, key)));
  return cell;
}

export function configureAllPagesPropertiesUi(nextHost: AllPagesPropertiesUiHost): void {
  host = nextHost;
}

export function renderAllPagesPropertyControls(): void {
  if (!host) return;
  const button = document.getElementById(
    "all-pages-property-filter-button"
  ) as HTMLButtonElement | null;
  const chips = document.getElementById("all-pages-property-filter-chips");
  const filters = normalizeAllPagesPropertyFilters(host.getPropertyFilters());
  if (button) {
    const count = button.querySelector<HTMLElement>(".all-pages-property-filter-count");
    if (count) count.textContent = filters.length ? String(filters.length) : "";
    button.classList.toggle("has-filters", filters.length > 0);
    button.setAttribute("aria-label", `${translate("Filtrar por propiedades")}: ${filters.length}`);
    button.title = translate("Filtrar por propiedades");
  }
  const addColumnButton = document.getElementById(
    "all-pages-add-column"
  ) as HTMLButtonElement | null;
  if (addColumnButton) {
    addColumnButton.textContent = "+";
    addColumnButton.title = translate("Añadir propiedad");
    addColumnButton.setAttribute("aria-label", translate("Añadir propiedad"));
  }
  if (!chips) return;
  chips.hidden = filters.length === 0;
  chips.replaceChildren();
  filters.forEach((filter, index) => {
    const chip = makeElement("div", "all-pages-property-filter-chip");
    chip.appendChild(
      makeElement("span", "all-pages-property-filter-chip-label", filterSummary(filter))
    );
    const remove = makeElement("button", "all-pages-property-filter-chip-remove", "×");
    remove.type = "button";
    remove.title = translate("Quitar filtro");
    remove.setAttribute("aria-label", `${translate("Quitar filtro")}: ${filter.key}`);
    remove.addEventListener("click", () => {
      const current = host?.getPropertyFilters() || [];
      host?.setPropertyFilters(
        current.filter((_, filterIndex) => filterIndex !== index),
        host?.getPropertyFilterLogic() || "and"
      );
    });
    chip.appendChild(remove);
    chips.appendChild(chip);
  });
}

document.getElementById("all-pages-property-filter-button")?.addEventListener(
  "click",
  openPropertyFiltersDialog
);
document.getElementById("all-pages-add-column")?.addEventListener(
  "click",
  openAddPropertyColumnDialog
);
