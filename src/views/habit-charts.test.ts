// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { renderHabitChart, type HabitChartData } from "./habit-charts";

const data: HabitChartData = {
  dates: ["2026-12-01", "2026-12-02", "2026-12-03"],
  series: [
    { name: "Ejercicio", color: "#3b82f6", values: [1, null, 3] },
  ],
};

describe("gráficos de hábitos", () => {
  it("dibuja la línea con huecos y puntos solo en los datos", () => {
    const svg = renderHabitChart("line", data, { goal: 2 })!;
    expect(svg).not.toBeNull();
    const path = svg.querySelector(".habit-chart-line-path")!;
    // El día sin dato continúa el valor anterior.
    expect(path.getAttribute("d")).toBe("M8.0 72.0 L160.0 72.0 L312.0 8.0");
    expect(svg.querySelectorAll(".habit-chart-point")).toHaveLength(3);
    expect(svg.querySelector(".habit-chart-goal")).not.toBeNull();
    expect(svg.getAttribute("role")).toBe("img");
  });

  it("sin relleno, el día vacío deja hueco; un 0 se dibuja en la base", () => {
    const gapped = renderHabitChart("line", data, { fillMissing: false })!;
    expect(gapped.querySelector(".habit-chart-line-path")!.getAttribute("d")).toBe(
      "M8.0 72.0 L312.0 8.0"
    );
    expect(gapped.querySelectorAll(".habit-chart-point")).toHaveLength(2);

    const withZero = renderHabitChart("line", {
      dates: ["2026-12-01", "2026-12-02"],
      series: [{ name: "A", color: "#3b82f6", values: [1, 0] }],
    })!;
    const points = [...withZero.querySelectorAll(".habit-chart-point")];
    expect(points).toHaveLength(2);
    expect(Number(points[1].getAttribute("cy"))).toBe(104);
  });

  it("el área añade el relleno bajo la curva", () => {
    const svg = renderHabitChart("area", data)!;
    expect(svg.querySelector(".habit-chart-area-path")).not.toBeNull();
    expect(svg.querySelector(".habit-chart-line-path")).not.toBeNull();
  });

  it("las barras ignoran huecos y ceros", () => {
    const svg = renderHabitChart("bar", data)!;
    expect(svg.querySelectorAll(".habit-chart-bar")).toHaveLength(2);
  });

  it("el calendario mensual pinta un día por fecha del último mes", () => {
    const svg = renderHabitChart("month", data)!;
    const days = [...svg.querySelectorAll<SVGRectElement>(".habit-chart-day")];
    expect(days).toHaveLength(3);
    expect(days[0].dataset.date).toBe("2026-12-01");
    expect(days[0].dataset.value).toBe("1");
    expect(days[1].dataset.value).toBe("");
  });

  it("el pastel reparte los días activos", () => {
    const svg = renderHabitChart("pie", data)!;
    const slices = [...svg.querySelectorAll(".habit-chart-pie-slice")];
    expect(slices).toHaveLength(2);
    expect(slices[0].querySelector("title")?.textContent).toBe("Ejercicio: 2");
  });

  it("el medidor dibuja pista, valor y etiqueta", () => {
    const svg = renderHabitChart("gauge", data, { goal: 2 })!;
    expect(svg.querySelector(".habit-chart-gauge-track")).not.toBeNull();
    expect(svg.querySelector(".habit-chart-gauge-value-path")).not.toBeNull();
    expect(svg.querySelector(".habit-chart-gauge-label")?.textContent).toBe("3 / 2");
  });

  it("las barras apiladas suman las series por fecha", () => {
    const stacked = renderHabitChart("stacked", {
      dates: ["2026-12-01", "2026-12-02"],
      series: [
        { name: "A", color: "#3b82f6", values: [1, 2] },
        { name: "B", color: "#22c55e", values: [2, 0] },
      ],
    })!;
    const bars = [...stacked.querySelectorAll(".habit-chart-stack")];
    expect(bars).toHaveLength(3);
    // La segunda franja del día 1 se apila encima (y menor).
    expect(Number(bars[1].getAttribute("y"))).toBeLessThan(Number(bars[0].getAttribute("y")));
  });

  it("un tipo desconocido devuelve null", () => {
    expect(renderHabitChart("nope" as never, data)).toBeNull();
  });
});
