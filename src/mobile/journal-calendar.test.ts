// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { PageData } from "../types";
import { renderMobileJournalCalendar, type MobileJournalCalendarHost } from "./journal-calendar";

function host(overrides: Partial<MobileJournalCalendarHost> = {}): MobileJournalCalendarHost {
  return {
    getMonth: () => new Date(2026, 11, 1),
    setMonth: vi.fn(),
    getPages: () =>
      [
        { id: "p-1", title: "Diarios", path: "Diarios.md", journalDate: "2026-12-03", blocks: [] },
      ] as PageData[],
    openJournal: vi.fn(),
    rerender: vi.fn(),
    ...overrides,
  };
}

describe("calendario de diarios Mobile", () => {
  it("pinta mes, 42 días y marca el diario existente", () => {
    const container = document.createElement("div");
    renderMobileJournalCalendar(container, host());
    expect(container.querySelector(".journal-calendar-header h2")?.textContent).toBe("diciembre 2026");
    const days = container.querySelectorAll(".journal-calendar-day");
    expect(days).toHaveLength(42);
    expect(container.querySelectorAll(".journal-calendar-day.has-journal")).toHaveLength(1);
    expect(container.querySelectorAll(".journal-calendar-day.outside-month:disabled").length).toBeGreaterThan(0);
  });

  it("abre el diario del día pulsado", () => {
    const options = host();
    const container = document.createElement("div");
    renderMobileJournalCalendar(container, options);
    const inMonth = [...container.querySelectorAll<HTMLButtonElement>(".journal-calendar-day")].find(
      (day) => !day.disabled
    );
    inMonth?.click();
    expect(options.openJournal).toHaveBeenCalledWith("2026-12-01");
  });

  it("navega al mes anterior y al siguiente", () => {
    const options = host();
    const container = document.createElement("div");
    renderMobileJournalCalendar(container, options);
    const [previous, next] = container.querySelectorAll<HTMLButtonElement>(
      ".journal-calendar-navigation button"
    );
    next.click();
    expect(options.setMonth).toHaveBeenCalledWith(new Date(2027, 0, 1));
    previous.click();
    expect(options.setMonth).toHaveBeenCalledWith(new Date(2026, 10, 1));
    expect(options.rerender).toHaveBeenCalledTimes(2);
  });
});
