import { describe, expect, it } from "vitest";
import { buildJournalCalendarDays, journalMonthLabel } from "./journal-calendar";

describe("journalMonthLabel", () => {
  it("en español quita el «de» y baja la inicial", () => {
    expect(journalMonthLabel(new Date(2026, 10, 1), "es")).toBe("noviembre 2026");
  });

  it("en otros idiomas usa el formato nativo", () => {
    expect(journalMonthLabel(new Date(2026, 10, 1), "en")).toContain("2026");
    expect(journalMonthLabel(new Date(2026, 10, 1), "en")).toContain("November");
  });
});

describe("buildJournalCalendarDays", () => {
  it("genera 42 días desde el lunes y marca mes, hoy y diarios", () => {
    // Diciembre de 2026 empieza en martes: la rejilla arranca el lunes 30 nov.
    const days = buildJournalCalendarDays(
      new Date(2026, 11, 1),
      new Set(["2026-12-03"]),
      "2026-12-14"
    );
    expect(days).toHaveLength(42);
    expect(days[0].dateKey).toBe("2026-11-30");
    expect(days[0].inMonth).toBe(false);
    expect(days[1].dateKey).toBe("2026-12-01");
    expect(days[1].inMonth).toBe(true);
    expect(days.find((day) => day.dateKey === "2026-12-03")?.hasJournal).toBe(true);
    expect(days.find((day) => day.dateKey === "2026-12-14")?.isToday).toBe(true);
  });

  it("funciona con meses que empiezan en domingo", () => {
    // Febrero de 2026 empieza en domingo: la rejilla arranca el lunes 26 ene.
    const days = buildJournalCalendarDays(new Date(2026, 1, 1), new Set(), "2026-02-10");
    expect(days[0].dateKey).toBe("2026-01-26");
    expect(days[6].dateKey).toBe("2026-02-01");
    expect(days[6].inMonth).toBe(true);
  });
});
