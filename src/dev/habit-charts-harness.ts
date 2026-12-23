/**
 * Harness visual de los gráficos de hábitos: pinta todos los tipos con datos
 * de ejemplo deterministas. Se abre en el servidor de desarrollo:
 *   http://localhost:1420/habit-charts-harness.html
 */
import { habitStats, type HabitSample } from "../editor/habits";
import { renderHabitChart, type HabitChartData } from "../views/habit-charts";

function series(days: number, offset = 0): HabitSample[] {
  const start = Date.UTC(2026, 10, 1); // 1 nov 2026
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(start + index * 86_400_000).toISOString().slice(0, 10);
    const value =
      index % 11 === 0 ? null : index % 8 === 0 ? 0 : ((index + offset) * 37) % 5;
    return { date, value };
  });
}

const samples = series(60);
const reading = series(60, 2);
const exercise: HabitChartData = {
  dates: samples.map((sample) => sample.date),
  series: [{ name: "Ejercicio", color: "#3b82f6", values: samples.map((sample) => sample.value) }],
};
const both: HabitChartData = {
  dates: exercise.dates,
  series: [
    exercise.series[0],
    { name: "Lectura", color: "#22c55e", values: reading.map((sample) => sample.value) },
  ],
};

const container = document.getElementById("charts")!;
const stats = habitStats(samples);
document.getElementById("stats")!.textContent =
  `total ${stats.total} · días activos ${stats.activeDays} · media ${stats.mean.toFixed(1)} · racha ${stats.currentStreak} (máx ${stats.maxStreak})`;

const kinds: Array<[Parameters<typeof renderHabitChart>[0], string, HabitChartData]> = [
  ["line", "Línea", exercise],
  ["area", "Área", exercise],
  ["bar", "Barras", exercise],
  ["stacked", "Apiladas (2 hábitos)", both],
  ["month", "Calendario mensual", exercise],
  ["pie", "Pastel", exercise],
  ["gauge", "Medidor", exercise],
];

for (const [kind, label, data] of kinds) {
  const card = document.createElement("section");
  card.className = "card";
  const title = document.createElement("h2");
  title.textContent = label;
  card.appendChild(title);
  const chart = renderHabitChart(kind, data, { goal: 3, label });
  if (chart) card.appendChild(chart);
  container.appendChild(card);
}
