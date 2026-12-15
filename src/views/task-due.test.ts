import { describe, expect, it } from "vitest";
import {
  formatTaskDueDate,
  localDayStart,
  parseTaskDueDateValue,
  taskDueDateInputValue,
  taskDueTint,
  taskDueUrgency,
} from "./task-due";

const now = new Date(2026, 11, 14, 15, 30);

describe("parseTaskDueDateValue", () => {
  it("parsea fecha sola e ISO y rechaza lo inválido", () => {
    expect(parseTaskDueDateValue("2026-12-03")?.getDate()).toBe(3);
    expect(parseTaskDueDateValue("2026-12-03T10:00:00.000Z")).toBeInstanceOf(Date);
    expect(parseTaskDueDateValue("no-es-fecha")).toBeNull();
    expect(localDayStart(new Date(2026, 11, 14, 15, 30)).getHours()).toBe(0);
  });
});

describe("urgencia y tinte", () => {
  it("hoy satura a 1, a 21 días es 0 y el pasado satura", () => {
    expect(taskDueUrgency("2026-12-14", now)).toBe(1);
    expect(taskDueUrgency("2027-01-04", now)).toBe(0);
    expect(taskDueUrgency("2026-12-01", now)).toBe(1);
    expect(taskDueUrgency("no-es-fecha", now)).toBe(0);
  });

  it("el tinte crece con la urgencia", () => {
    expect(taskDueTint(0)).toEqual({ surface: 0, text: 0, border: 35 });
    expect(taskDueTint(1)).toEqual({ surface: 10, text: 22, border: 90 });
    expect(taskDueTint(Number.NaN)).toEqual(taskDueTint(0));
  });
});

describe("formatTaskDueDate", () => {
  it("mantiene el original si no parsea y añade año solo si no es el actual", () => {
    expect(formatTaskDueDate("no-es-fecha", now)).toBe("no-es-fecha");
    expect(formatTaskDueDate("2026-12-03", now)).toContain("3");
    expect(formatTaskDueDate("2026-12-03", now)).not.toContain("26");
    expect(formatTaskDueDate("2024-06-01", now)).toContain("24");
  });
});

describe("taskDueDateInputValue", () => {
  it("recorta a YYYY-MM-DD y vacía lo inválido", () => {
    expect(taskDueDateInputValue("2026-12-03T10:00:00.000Z")).toBe("2026-12-03");
    expect(taskDueDateInputValue("2026-12-03")).toBe("2026-12-03");
    expect(taskDueDateInputValue("03/12/2026")).toBe("");
    expect(taskDueDateInputValue()).toBe("");
  });
});
