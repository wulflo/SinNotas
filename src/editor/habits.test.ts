import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import {
  HABITS_STORAGE_KEY,
  addDays,
  collectHabitSamples,
  createHabit,
  eachDateKey,
  frontmatterValue,
  habitStats,
  habitValue,
  pageDateKey,
  readHabits,
  trimHabitSamples,
  writeHabits,
  type HabitDefinition,
  type HabitStorage,
} from "./habits";

function page(overrides: Partial<PageData> = {}): PageData {
  return {
    id: "p-1",
    title: "Nota",
    path: "pages/Nota.md",
    blocks: [],
    ...overrides,
  };
}

function memoryStorage(): HabitStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

const exercise: Pick<HabitDefinition, "key" | "kind"> = { key: "ejercicio", kind: "number" };

describe("propiedades de hábito", () => {
  it("lee el valor YAML con `:` o `::` y quita comillas", () => {
    expect(frontmatterValue(["ejercicio: 30"], "ejercicio")).toBe("30");
    expect(frontmatterValue(["ejercicio:: 30"], "ejercicio")).toBe("30");
    expect(frontmatterValue(['lectura: "El Quijote"'], "lectura")).toBe("El Quijote");
    expect(frontmatterValue(["otra: 1"], "ejercicio")).toBeUndefined();
    expect(frontmatterValue(["ejercicio: 30"], "ejercicio")).toBe("30");
    // La clave no se interpreta como regex.
    expect(frontmatterValue(["a.b: 1"], "a.b")).toBe("1");
  });

  it("interpreta números, booleanos, texto y ausencia", () => {
    expect(habitValue(page({ frontmatter: ["ejercicio: 30"] }), exercise)).toBe(30);
    expect(habitValue(page({ frontmatter: ["ejercicio: 2,5"] }), exercise)).toBe(2.5);
    expect(
      habitValue(page({ frontmatter: ["ejercicio: sí"] }), { key: "ejercicio", kind: "boolean" })
    ).toBe(1);
    expect(
      habitValue(page({ frontmatter: ["ejercicio: no"] }), { key: "ejercicio", kind: "boolean" })
    ).toBe(0);
    expect(habitValue(page({ frontmatter: ["ejercicio: meditación"] }), exercise)).toBe(1);
    expect(habitValue(page({ frontmatter: [] }), exercise)).toBeNull();
  });

  it("fecha de la nota: diario o propiedad date", () => {
    expect(pageDateKey(page({ isJournal: true, journalDate: "2026-12-01" }))).toBe("2026-12-01");
    expect(pageDateKey(page({ frontmatter: ["date: 2026-12-02"] }))).toBe("2026-12-02");
    expect(pageDateKey(page({ frontmatter: ["fecha: 2026-12-03"] }))).toBe("2026-12-03");
    expect(pageDateKey(page({ frontmatter: ["date: mañana"] }))).toBeNull();
    expect(pageDateKey(page())).toBeNull();
  });
});

describe("serie y estadísticas", () => {
  const pages = [
    page({ id: "a", isJournal: true, journalDate: "2026-12-01", frontmatter: ["ejercicio: 20"] }),
    page({ id: "b", isJournal: true, journalDate: "2026-12-03", frontmatter: ["ejercicio: 40"] }),
    page({ id: "c", isJournal: true, journalDate: "2026-12-04", frontmatter: ["otra: 5"] }),
  ];

  it("rellena los días del rango con null cuando falta la propiedad", () => {
    const samples = collectHabitSamples(pages, exercise);
    expect(samples).toEqual([
      { date: "2026-12-01", value: 20 },
      { date: "2026-12-02", value: null },
      { date: "2026-12-03", value: 40 },
      { date: "2026-12-04", value: null },
    ]);
  });

  it("respeta el rango indicado y las utilidades de fecha", () => {
    expect(collectHabitSamples(pages, exercise, { start: "2026-12-03", end: "2026-12-03" })).toEqual([
      { date: "2026-12-03", value: 40 },
    ]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(eachDateKey("2026-12-30", "2027-01-01")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
    expect(eachDateKey("2026-12-02", "2026-12-01")).toEqual([]);
  });

  it("sin datos no inventa serie", () => {
    expect(collectHabitSamples([page()], exercise)).toEqual([]);
  });

  it("recorta el gráfico al primer y último dato", () => {
    const samples = [
      { date: "2026-12-01", value: null },
      { date: "2026-12-02", value: 2 },
      { date: "2026-12-03", value: null },
      { date: "2026-12-04", value: 0 },
      { date: "2026-12-05", value: null },
    ];
    expect(trimHabitSamples(samples).map((sample) => sample.date)).toEqual([
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
    ]);
    expect(trimHabitSamples([{ date: "2026-12-01", value: null }])).toEqual([]);
  });

  it("cuenta total, días activos, media y rachas", () => {
    const stats = habitStats([
      { date: "2026-12-01", value: 1 },
      { date: "2026-12-02", value: 2 },
      { date: "2026-12-03", value: null },
      { date: "2026-12-04", value: 3 },
      { date: "2026-12-05", value: 1 },
    ]);
    expect(stats.total).toBe(7);
    expect(stats.activeDays).toBe(4);
    // Solo cuentan los 4 días con dato (el ausente no baja la media).
    expect(stats.mean).toBeCloseTo(7 / 4);
    expect(stats.maxStreak).toBe(2);
    expect(stats.currentStreak).toBe(2);
  });

  it("vacío no ensucia la media; un 0 explícito sí", () => {
    expect(
      habitStats([
        { date: "2026-12-01", value: 4 },
        { date: "2026-12-02", value: null },
        { date: "2026-12-03", value: 0 },
      ]).mean
    ).toBe(2);
    expect(
      habitStats([
        { date: "2026-12-01", value: null },
        { date: "2026-12-02", value: null },
      ]).mean
    ).toBe(0);
  });
});

describe("registro de hábitos", () => {
  it("crea con id único y rechaza claves repetidas o inválidas", () => {
    const first = createHabit({ key: "ejercicio", name: "Ejercicio" }, []);
    expect(first?.id).toBe("ejercicio");
    const second = createHabit({ key: "Ejer cicio" }, []);
    expect(second?.id).toBe("ejer-cicio");
    expect(createHabit({ key: "ejercicio" }, [first!])).toBeNull();
    expect(createHabit({ key: "  " }, [])).toBeNull();
    const clash = createHabit({ key: "ejercicio" }, [{ ...first!, key: "otra" }]);
    expect(clash?.id).toBe("ejercicio-2");
  });

  it("persiste y sanea la lista guardada", () => {
    const storage = memoryStorage();
    const habit = createHabit({ key: "lectura", color: "#22c55e", chart: "bar" }, []);
    writeHabits([habit!], storage);
    expect(JSON.parse(storage.data.get(HABITS_STORAGE_KEY)!)).toHaveLength(1);
    expect(readHabits(storage)[0]).toMatchObject({ key: "lectura", chart: "bar", color: "#22c55e" });

    storage.data.set(
      HABITS_STORAGE_KEY,
      JSON.stringify([
        { key: "lectura", chart: "no-existe" },
        { key: "lectura" },
        { key: "" },
        "basura",
      ])
    );
    const habits = readHabits(storage);
    expect(habits).toHaveLength(1);
    expect(habits[0].chart).toBe("line");
    expect(readHabits(memoryStorage())).toEqual([]);
  });
});
