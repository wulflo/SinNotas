/**
 * Sección «Hábitos» dentro de la vista Diarios: alta de un hábito sobre una
 * propiedad YAML, edición (tipo, objetivo, color, gráfico), estadísticas y
 * gráfico por tarjeta. Los datos salen siempre de las notas del diario.
 */
import type { PageData } from "../types";
import { translate } from "../i18n";
import {
  HABIT_CHART_KINDS,
  addDays,
  collectHabitSamples,
  createHabit,
  habitStats,
  pageDateKey,
  readHabits,
  trimHabitSamples,
  writeHabits,
  type HabitChartKind,
  type HabitDefinition,
} from "../editor/habits";
import { renderHabitChart } from "./habit-charts";
import { migrateSelect } from "./custom-select";

export interface HabitsViewHost {
  getPages(): PageData[];
  /** Abre el diario de esa fecha (lo crea si no existe). */
  openDate(date: string): void;
  /** Abre la nota que sirve de plantilla del diario. */
  openDailyTemplate(): void;
}

const CHART_LABELS: Record<HabitChartKind, string> = {
  line: "Línea",
  area: "Área",
  bar: "Barras",
  stacked: "Apiladas",
  month: "Calendario",
  pie: "Pastel",
  gauge: "Medidor",
};

type HabitRange = "30" | "90" | "365" | "all";
let habitRange: HabitRange = "90";

/** Rango de fechas del selector, anclado al último dato de los diarios. */
function habitRangeFor(pages: readonly PageData[]): { start?: string; end?: string } {
  if (habitRange === "all") return {};
  const dates = pages
    .map((page) => pageDateKey(page))
    .filter((date): date is string => !!date)
    .sort();
  if (dates.length === 0) return {};
  const end = dates[dates.length - 1];
  return { start: addDays(end, -(Number(habitRange) - 1)), end };
}

/** Una serie por hábito alineada por fecha (ausente = 0 para apilar). */

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function smallSelect(
  options: ReadonlyArray<{ value: string; label: string }>,
  value: string,
  onchange: (value: string) => void
): HTMLSelectElement {
  const select = element("select", "habit-control-select");
  for (const option of options) {
    const item = element("option", undefined, option.label);
    item.value = option.value;
    select.appendChild(item);
  }
  select.value = value;
  select.addEventListener("change", () => onchange(select.value));
  return select;
}

export function renderHabitsView(container: HTMLElement, host: HabitsViewHost): void {
  container.replaceChildren();
  const habits = readHabits();

  const header = element("div", "habits-header");
  const title = element("h2", "habits-title", translate("Hábitos"));
  const range = habitRangeFor(host.getPages());
  const rangeSelect = smallSelect(
    [
      { value: "30", label: translate("30 días") },
      { value: "90", label: translate("90 días") },
      { value: "365", label: translate("1 año") },
      { value: "all", label: translate("Todo") },
    ],
    habitRange,
    (value) => {
      habitRange = value as HabitRange;
      renderHabitsView(container, host);
    }
  );
  rangeSelect.setAttribute("aria-label", translate("Rango"));
  rangeSelect.classList.add("habits-range");
  const templateButton = element("button", "font-option-btn habits-template-button", translate("Plantilla"));
  templateButton.type = "button";
  templateButton.addEventListener("click", () => host.openDailyTemplate());
  header.append(title, rangeSelect, templateButton);
  container.appendChild(header);
  // Migrar con el select ya en el DOM (migrateSelect exige parentElement).
  migrateSelect(rangeSelect);
  rangeSelect.previousElementSibling?.classList.add("habits-range-button");

  const save = (next: readonly HabitDefinition[]): void => {
    writeHabits(next);
    renderHabitsView(container, host);
  };

  // Alta rápida: solo la propiedad YAML; el resto se edita en la tarjeta.
  const addRow = element("div", "habit-add-row");
  const keyInput = element("input", "habit-add-input");
  keyInput.type = "text";
  keyInput.maxLength = 120;
  keyInput.placeholder = translate("Hábito");
  keyInput.setAttribute("aria-label", translate("Hábito"));
  const addButton = element("button", "font-option-btn", translate("Añadir"));
  addButton.type = "button";
  const addHabit = (): void => {
    const habit = createHabit({ key: keyInput.value }, habits);
    if (!habit) {
      keyInput.setAttribute("aria-invalid", "true");
      keyInput.focus({ preventScroll: true });
      return;
    }
    keyInput.removeAttribute("aria-invalid");
    keyInput.value = "";
    save([...habits, habit]);
  };
  addButton.addEventListener("click", addHabit);
  keyInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addHabit();
    }
  });
  addRow.append(keyInput, addButton);
  container.appendChild(addRow);

  const grid = element("div", "habits-grid");
  container.appendChild(grid);

  if (habits.length === 0) {
    container.appendChild(
      element(
        "p",
        "habits-empty",
        translate("Sin hábitos todavía: añade una propiedad de tus diarios.")
      )
    );
    return;
  }

  habits.forEach((habit) => {
    const samples = collectHabitSamples(host.getPages(), habit, range);
    // El gráfico va del primer al último dato; las estadísticas usan el rango.
    const chartSamples = trimHabitSamples(samples);
    const stats = habitStats(samples);
    const card = element("article", "habit-card");
    card.dataset.habitId = habit.id;

    const head = element("div", "habit-card-head");
    const name = element("input", "habit-card-title");
    name.type = "text";
    name.value = habit.name;
    name.maxLength = 60;
    name.setAttribute("aria-label", translate("Nombre"));
    name.addEventListener("change", () => {
      const value = name.value.trim();
      if (!value) {
        name.value = habit.name;
        return;
      }
      save(habits.map((entry) => (entry.id === habit.id ? { ...entry, name: value } : entry)));
    });
    const remove = element("button", "btn-icon habit-remove");
    remove.type = "button";
    remove.title = translate("Eliminar hábito");
    remove.setAttribute("aria-label", `${translate("Eliminar hábito")}: ${habit.name}`);
    remove.textContent = "×";
    remove.addEventListener("click", () => save(habits.filter((entry) => entry.id !== habit.id)));
    head.append(name);
    // La clave solo aporta si difiere del nombre visible.
    if (habit.name !== habit.key) head.append(element("span", "habit-card-key", habit.key));
    head.append(remove);

    const statsRow = element("div", "habit-stats");
    const stat = (label: string, value: string): HTMLElement => {
      const wrap = element("span");
      wrap.append(element("strong", undefined, value), document.createTextNode(` ${label}`));
      return wrap;
    };
    statsRow.append(
      stat(translate("total"), stats.total.toLocaleString()),
      stat(translate("media"), stats.mean.toFixed(1)),
      stat(translate("racha"), String(stats.currentStreak))
    );

    const chartWrap = element("div", "habit-chart-wrap");
    const chart = renderHabitChart(
      habit.chart,
      {
        dates: chartSamples.map((sample) => sample.date),
        series: [
          {
            name: habit.name,
            color: habit.color,
            values: chartSamples.map((sample) => sample.value),
          },
        ],
      },
      { goal: habit.goal, label: habit.name }
    );
    if (chart) {
      chart.addEventListener("click", (event) => {
        const day = (event.target as Element | null)?.closest<SVGElement>(".habit-chart-day");
        if (day?.dataset.date) host.openDate(day.dataset.date);
      });
      chartWrap.appendChild(chart);
    } else {
      chartWrap.appendChild(
        element("p", "habits-empty", translate("Gráfico no disponible todavía."))
      );
    }

    const controls = element("div", "habit-controls");
    const goalLabel = element("label", "habit-control");
    goalLabel.append(document.createTextNode(translate("Objetivo")));
    const goal = element("input", "habit-control-number");
    goal.type = "number";
    goal.min = "0";
    goal.step = "0.5";
    goal.value = String(habit.goal);
    goal.addEventListener("change", () => {
      const value = Math.max(0, Number(goal.value) || 0);
      save(habits.map((entry) => (entry.id === habit.id ? { ...entry, goal: value } : entry)));
    });
    goalLabel.appendChild(goal);

    const colorLabel = element("label", "habit-control");
    colorLabel.append(document.createTextNode(translate("Color")));
    const color = element("input", "habit-control-color");
    color.type = "color";
    color.value = habit.color;
    color.addEventListener("change", () => {
      save(habits.map((entry) => (entry.id === habit.id ? { ...entry, color: color.value } : entry)));
    });
    colorLabel.appendChild(color);

    const kind = smallSelect(
      [
        { value: "number", label: translate("Número") },
        { value: "boolean", label: translate("Sí/no") },
      ],
      habit.kind,
      (value) =>
        save(
          habits.map((entry) =>
            entry.id === habit.id ? { ...entry, kind: value === "boolean" ? "boolean" : "number" } : entry
          )
        )
    );
    kind.setAttribute("aria-label", translate("Tipo"));

    const chartSelect = smallSelect(
      HABIT_CHART_KINDS.map((chartKind) => ({
        value: chartKind,
        label: translate(CHART_LABELS[chartKind]),
      })),
      habit.chart,
      (value) =>
        save(
          habits.map((entry) =>
            entry.id === habit.id ? { ...entry, chart: value as HabitChartKind } : entry
          )
        )
    );
    chartSelect.setAttribute("aria-label", translate("Gráfico"));

    controls.append(goalLabel, colorLabel, kind, chartSelect);
    migrateSelect(kind);
    migrateSelect(chartSelect);
    card.append(head, statsRow, chartWrap, controls);
    grid.appendChild(card);
  });
}
