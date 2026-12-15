/**
 * Formulario de nueva tarea en Mobile: título, fecha con mini calendario y
 * guardado en el diario. Extraído de `review-app.ts`.
 */
import { localDateKey } from "../editor/local-date";
import { currentLanguage, translate } from "../i18n";
import type { KanbanStatus } from "../types";
import { KanbanManager } from "../views/kanban-view";
import { JOURNAL_WEEKDAY_KEYS } from "../views/journal-calendar";
import { formatTaskDateKey } from "./review-helpers";
import { MOBILE_ICONS } from "./mobile-icons";

export interface NewTaskFormHost {
  getStatus(): KanbanStatus;
  mountMenu(menu: HTMLElement, anchor: HTMLElement): void;
  closeMenu(): void;
  createJournal(dateKey: string): { title: string };
  appendBlockToPage(title: string, content: string): Promise<boolean>;
  showToast(message: string): void;
  refresh(): void;
}

export function openNewTaskForm(anchor: HTMLElement, host: NewTaskFormHost): void {
  host.closeMenu();
    const menu = document.createElement("div");
    menu.className = "mobile-task-menu mobile-task-add-menu";
    const today = localDateKey(new Date());
    const title = document.createElement("input");
    title.type = "text";
    title.placeholder = translate("Título de la tarea");
    title.setAttribute("aria-label", translate("Título de la tarea"));
    let selectedDate = today;
    let calendarMonth = new Date(`${today}T00:00:00`);
    const dateField = document.createElement("div");
    dateField.className = "mobile-task-date-field";
    const date = document.createElement("button");
    date.type = "button";
    date.className = "mobile-task-date-trigger";
    date.setAttribute("aria-label", translate("Fecha de la nota diaria"));
    date.setAttribute("aria-expanded", "false");
    date.setAttribute("aria-controls", "mobile-task-calendar");
    date.textContent = formatTaskDateKey(selectedDate);
    const calendar = document.createElement("section");
    calendar.className = "journal-calendar mobile-task-calendar";
    calendar.id = "mobile-task-calendar";
    calendar.hidden = true;
    calendar.setAttribute("role", "dialog");
    calendar.setAttribute("aria-label", translate("Fecha de la nota diaria"));

    const renderCalendar = (): void => {
      const header = document.createElement("header");
      header.className = "journal-calendar-header";
      const monthTitle = document.createElement("h2");
      const monthLabel = calendarMonth.toLocaleDateString(currentLanguage(), { month: "long", year: "numeric" });
      monthTitle.textContent = currentLanguage() === "es"
        ? monthLabel.replace(/\s+de\s+/i, " ").replace(/^./, (c) => c.toLowerCase())
        : monthLabel;
      const navigation = document.createElement("div");
      navigation.className = "journal-calendar-navigation";
      const previousMonth = document.createElement("button");
      previousMonth.type = "button";
      previousMonth.className = "btn-icon";
      previousMonth.setAttribute("aria-label", translate("Mes anterior"));
      previousMonth.textContent = "‹";
      previousMonth.addEventListener("click", () => {
        calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1);
        renderCalendar();
      });
      const nextMonth = document.createElement("button");
      nextMonth.type = "button";
      nextMonth.className = "btn-icon";
      nextMonth.setAttribute("aria-label", translate("Mes siguiente"));
      nextMonth.textContent = "›";
      nextMonth.addEventListener("click", () => {
        calendarMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1);
        renderCalendar();
      });
      navigation.append(previousMonth, nextMonth);
      header.append(monthTitle, navigation);

      const grid = document.createElement("div");
      grid.className = "journal-calendar-grid";
      const topSeparator = document.createElement("div");
      topSeparator.className = "journal-calendar-separator";
      topSeparator.setAttribute("aria-hidden", "true");
      grid.appendChild(topSeparator);
      JOURNAL_WEEKDAY_KEYS.forEach((name) => {
        const weekday = document.createElement("span");
        weekday.className = "journal-calendar-weekday";
        weekday.textContent = translate(name);
        grid.appendChild(weekday);
      });
      const separator = document.createElement("div");
      separator.className = "journal-calendar-separator";
      separator.setAttribute("aria-hidden", "true");
      grid.appendChild(separator);

      const firstOfMonth = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1);
      const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
      const firstCalendarDay = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), 1 - mondayOffset);
      const todayKey = localDateKey(new Date());
      for (let index = 0; index < 42; index += 1) {
        const dayDate = new Date(firstCalendarDay.getFullYear(), firstCalendarDay.getMonth(), firstCalendarDay.getDate() + index);
        const dateKey = localDateKey(dayDate);
        const isCurrentMonth = dayDate.getMonth() === calendarMonth.getMonth();
        const day = document.createElement("button");
        day.type = "button";
        day.className = "journal-calendar-day";
        day.classList.toggle("outside-month", !isCurrentMonth);
        day.classList.toggle("is-today", dateKey === todayKey);
        day.classList.toggle("is-selected", dateKey === selectedDate);
        day.setAttribute("aria-pressed", String(dateKey === selectedDate));
        day.setAttribute("aria-label", dayDate.toLocaleDateString(currentLanguage(), { dateStyle: "full" }));
        day.textContent = String(dayDate.getDate());
        day.addEventListener("click", () => {
          selectedDate = dateKey;
          calendarMonth = new Date(dayDate.getFullYear(), dayDate.getMonth(), 1);
          date.textContent = formatTaskDateKey(selectedDate);
          calendar.hidden = true;
          date.setAttribute("aria-expanded", "false");
          renderCalendar();
        });
        grid.appendChild(day);
      }
      calendar.replaceChildren(header, grid);
    };

    date.addEventListener("click", () => {
      const open = calendar.hidden;
      calendar.hidden = !open;
      date.setAttribute("aria-expanded", String(open));
      if (open) renderCalendar();
    });
    dateField.append(date, calendar);
    const save = document.createElement("button");
    save.type = "button";
    save.className = "mobile-task-menu-item";
    save.innerHTML = MOBILE_ICONS.check;
    save.append(translate("Guardar"));
    save.addEventListener("click", () => {
      const text = title.value.trim();
      const value = selectedDate || today;
      if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
      const prefix = host.getStatus() === "todo" ? "TODO"
        : host.getStatus() === "doing" ? "DOING" : "DONE";
      const content = KanbanManager.formatBlockWithStatus(
        `${prefix} ${text}\ntask-due:: ${value}`,
        host.getStatus()
      );
      const journal = host.createJournal(value);
      void host.appendBlockToPage(journal.title, content).then((saved) => {
        if (saved) {
          host.closeMenu();
          host.refresh();
        } else {
          host.showToast(translate("No se pudo guardar la tarea."));
        }
      });
    });
    menu.append(title, dateField, save);
    // El ancla es el botón «+»; el menú se coloca tras la cabecera de la
    // columna, no dentro de ella (que es un flex row).
    host.mountMenu(menu, anchor.parentElement ?? anchor);
    title.focus();
  }

