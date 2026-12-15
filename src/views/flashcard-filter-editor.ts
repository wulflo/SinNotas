/**
 * Editor del árbol de filtros del Listado de tarjetas: grupos AND/OR, hojas
 * por campo y persistencia a través del host. Extraído de `desktop.ts`.
 */
import { onLanguageChange, translate } from "../i18n";
import {
  FLASHCARD_FILTER_FIELDS,
  FLASHCARD_FILTER_VALUES,
  appendToFlashcardFilterGroup,
  countFlashcardFilterLeaves,
  createFlashcardFilterId,
  emptyFlashcardFilterGroup,
  removeFlashcardFilterNode,
  updateFlashcardFilterNode,
  type FlashcardFilterField,
  type FlashcardFilterNode,
} from "./flashcard-filters";
import { migrateSelect } from "./custom-select";

const FIELD_LABELS: Record<FlashcardFilterField, string> = {
  state: "Estado",
  suspended: "Suspensión",
  leeched: "Sanguijuela",
  due: "Vencimiento",
};
const VALUE_LABELS: Record<FlashcardFilterField, Record<string, string>> = {
  state: {
    new: "Nueva",
    learning: "En aprendizaje",
    young: "Joven",
    mature: "Madura",
    suspended: "Suspendida",
  },
  suspended: { yes: "Suspendida", no: "No suspendida" },
  leeched: { yes: "Sanguijuela" },
  due: { due: "Vencida", "not-due": "No vencida" },
};

export interface FlashcardFilterEditorOptions {
  container: HTMLElement;
  toggle: HTMLButtonElement | null;
  count: HTMLElement | null;
  panel: HTMLElement | null;
  getTree(): FlashcardFilterNode;
  /** Guarda el árbol (el llamador decide dónde). */
  setTree(tree: FlashcardFilterNode): void;
  /** Tras cambiar el árbol: repaginar y repintar el Listado. */
  onChanged(): void;
}

export class FlashcardFilterEditor {
  constructor(private readonly options: FlashcardFilterEditorOptions) {
    if (options.toggle) {
      const toggle = options.toggle;
      toggle.addEventListener("click", () => {
        if (!options.panel) return;
        const open = options.panel.hidden;
        options.panel.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
      });
    }
    onLanguageChange(() => {
      this.render();
      this.renderChrome();
    });
  }

  /** Cabecera del panel: contador y estado activo del botón. */
  renderChrome(): void {
    const { count, toggle } = this.options;
    const active = countFlashcardFilterLeaves(this.options.getTree());
    if (count) {
      count.hidden = active === 0;
      count.textContent = String(active);
    }
    toggle?.classList.toggle("active", active > 0);
  }

  render(): void {
    const { container } = this.options;
    const tree = this.options.getTree();
    container.replaceChildren();
    if (tree.kind !== "group") return;
    this.renderGroup(container, tree, 0);
    container
      .querySelectorAll<HTMLSelectElement>("select")
      .forEach((select) => migrateSelect(select));
  }

  private commit(tree: FlashcardFilterNode): void {
    this.options.setTree(tree);
    this.render();
    this.renderChrome();
    this.options.onChanged();
  }

  private fieldLabel(field: FlashcardFilterField): string {
    return translate(FIELD_LABELS[field]);
  }

  private valueLabel(field: FlashcardFilterField, value: string): string {
    return translate(VALUE_LABELS[field][value] ?? value);
  }

  private makeField(
    id: string,
    labelText: string,
    options: Array<{ value: string; label: string }>,
    value: string,
    onChange: (value: string) => void
  ): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "all-pages-modal-field";
    const select = document.createElement("select");
    select.id = id;
    if (labelText) {
      const label = document.createElement("label");
      label.htmlFor = id;
      label.textContent = labelText;
      wrapper.appendChild(label);
    }
    for (const option of options) {
      const element = document.createElement("option");
      element.value = option.value;
      element.textContent = option.label;
      select.appendChild(element);
    }
    select.value = value;
    select.addEventListener("change", () => onChange(select.value));
    wrapper.append(select);
    return wrapper;
  }

  private renderRow(
    container: HTMLElement,
    leaf: FlashcardFilterNode & { kind: "filter" }
  ): void {
    const tree = this.options.getTree();
    const row = document.createElement("div");
    row.className = "all-pages-filter-row";

    const field = this.makeField(
      `flashcard-filter-field-${leaf.id}`,
      translate("Tipo"),
      FLASHCARD_FILTER_FIELDS.map((value) => ({
        value,
        label: this.fieldLabel(value),
      })),
      leaf.field,
      (value) => {
        const nextField = value as FlashcardFilterField;
        this.commit(
          updateFlashcardFilterNode(tree, leaf.id, (node) =>
            node.kind === "filter"
              ? { ...node, field: nextField, value: FLASHCARD_FILTER_VALUES[nextField][0] }
              : node
          )
        );
      }
    );

    const valueField = this.makeField(
      `flashcard-filter-value-${leaf.id}`,
      translate("Valor"),
      FLASHCARD_FILTER_VALUES[leaf.field].map((option) => ({
        value: option,
        label: this.valueLabel(leaf.field, option),
      })),
      leaf.value,
      (next) =>
        this.commit(
          updateFlashcardFilterNode(tree, leaf.id, (node) =>
            node.kind === "filter" ? { ...node, value: next } : node
          )
        )
    );

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "font-option-btn";
    remove.textContent = "×";
    remove.title = translate("Quitar filtro");
    remove.addEventListener("click", () =>
      this.commit(removeFlashcardFilterNode(tree, leaf.id))
    );

    row.append(field, valueField, remove);
    container.appendChild(row);
  }

  private renderGroup(
    container: HTMLElement,
    group: FlashcardFilterNode & { kind: "group" },
    depth: number
  ): void {
    const tree = this.options.getTree();
    const groupEl = document.createElement("div");
    groupEl.className = `all-pages-filter-group${depth > 0 ? " is-nested" : ""}`;

    const header = document.createElement("div");
    header.className = "all-pages-filter-group-header";
    const logicField = this.makeField(
      depth === 0 ? "flashcard-filter-logic" : `flashcard-filter-logic-${group.id}`,
      "",
      [
        { value: "and", label: translate("Todas las condiciones (and)") },
        { value: "or", label: translate("Cualquiera de las condiciones (or)") },
      ],
      group.logic,
      (value) =>
        this.commit(
          updateFlashcardFilterNode(tree, group.id, (node) =>
            node.kind === "group" ? { ...node, logic: value === "or" ? "or" : "and" } : node
          )
        )
    );
    // Sin etiqueta visible: el nombre accesible va en el select.
    logicField
      .querySelector("select")
      ?.setAttribute("aria-label", translate("Coincidir condiciones"));
    header.appendChild(logicField);
    if (depth > 0) {
      const removeGroup = document.createElement("button");
      removeGroup.type = "button";
      removeGroup.className = "font-option-btn";
      removeGroup.textContent = "×";
      removeGroup.title = translate("Quitar grupo");
      removeGroup.addEventListener("click", () =>
        this.commit(removeFlashcardFilterNode(tree, group.id))
      );
      header.appendChild(removeGroup);
    }
    groupEl.appendChild(header);

    for (const child of group.children) {
      if (child.kind === "filter") this.renderRow(groupEl, child);
      else this.renderGroup(groupEl, child, depth + 1);
    }

    const actions = document.createElement("div");
    actions.className = "all-pages-filter-group-actions";
    const addFilter = document.createElement("button");
    addFilter.type = "button";
    addFilter.className = "font-option-btn";
    addFilter.textContent = `+ ${translate("Añadir filtro")}`;
    addFilter.addEventListener("click", () =>
      this.commit(
        appendToFlashcardFilterGroup(tree, group.id, {
          kind: "filter",
          id: createFlashcardFilterId(),
          field: "state",
          value: "new",
        })
      )
    );
    const addGroup = document.createElement("button");
    addGroup.type = "button";
    addGroup.className = "font-option-btn";
    addGroup.textContent = `+ ${translate("Añadir grupo de filtros")}`;
    addGroup.addEventListener("click", () =>
      this.commit(appendToFlashcardFilterGroup(tree, group.id, emptyFlashcardFilterGroup("or")))
    );
    actions.append(addFilter, addGroup);
    groupEl.appendChild(actions);
    container.appendChild(groupEl);
  }
}
