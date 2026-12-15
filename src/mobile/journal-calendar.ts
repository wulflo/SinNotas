/**
 * Calendario de diarios de la hoja de páginas en Mobile. Extraído de
 * `review-app.ts`; el modelo de la rejilla es compartido con Desktop.
 */
import { currentLanguage, translate } from "../i18n";
import type { PageData } from "../types";
import {
  JOURNAL_WEEKDAY_KEYS,
  buildJournalCalendarDays,
  journalMonthLabel,
} from "../views/journal-calendar";

export interface MobileJournalCalendarHost {
  getMonth(): Date;
  setMonth(month: Date): void;
  getPages(): PageData[];
  /** Crea/abre el diario de esa fecha y repinta la app. */
  openJournal(dateKey: string): void;
  /** Vuelve a pintar el calendario en el contenedor. */
  rerender(container: HTMLElement): void;
}

export function renderMobileJournalCalendar(
  container: HTMLElement,
  host: MobileJournalCalendarHost
): void {
  const month = host.getMonth();
  const calendar = document.createElement("section");
  calendar.className = "journal-calendar";

  const header = document.createElement("header");
  header.className = "journal-calendar-header";
  const monthTitle = document.createElement("h2");
  monthTitle.textContent = journalMonthLabel(month, currentLanguage());
  const navigation = document.createElement("div");
  navigation.className = "journal-calendar-navigation";
  const previousMonth = document.createElement("button");
  previousMonth.type = "button";
  previousMonth.className = "btn-icon";
  previousMonth.setAttribute("aria-label", translate("Mes anterior"));
  previousMonth.textContent = "‹";
  previousMonth.addEventListener("click", () => {
    host.setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1));
    host.rerender(container);
  });
  const nextMonth = document.createElement("button");
  nextMonth.type = "button";
  nextMonth.className = "btn-icon";
  nextMonth.setAttribute("aria-label", translate("Mes siguiente"));
  nextMonth.textContent = "›";
  nextMonth.addEventListener("click", () => {
    host.setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1));
    host.rerender(container);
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

  const existingDates = new Set(
    host.getPages().map((page) => page.journalDate).filter((date): date is string => Boolean(date))
  );
  for (const {
    date,
    dateKey,
    inMonth: isCurrentMonth,
    isToday,
    hasJournal,
  } of buildJournalCalendarDays(month, existingDates)) {
    const day = document.createElement("button");
    day.type = "button";
    day.className = "journal-calendar-day";
    day.classList.toggle("outside-month", !isCurrentMonth);
    day.classList.toggle("is-today", isToday);
    day.classList.toggle("has-journal", hasJournal);
    day.disabled = !isCurrentMonth;
    day.setAttribute(
      "aria-label",
      `${date.toLocaleDateString(currentLanguage(), { dateStyle: "full" })}${hasJournal ? `, ${translate("diario existente")}` : `, ${translate("crear diario")}`}`
    );
    const dayNumber = document.createElement("span");
    dayNumber.textContent = String(date.getDate());
    day.appendChild(dayNumber);
    if (hasJournal) {
      const marker = document.createElement("span");
      marker.className = "journal-calendar-marker";
      marker.setAttribute("aria-hidden", "true");
      day.appendChild(marker);
    }
    day.addEventListener("click", () => host.openJournal(dateKey));
    grid.appendChild(day);
  }
  calendar.append(header, grid);
  container.replaceChildren(calendar);
}
