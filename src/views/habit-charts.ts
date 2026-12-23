/**
 * Gráficos SVG de hábitos. Renderers puros: reciben la serie normalizada
 * (`dates` + valores por serie) y devuelven un `<svg>` listo para insertar.
 * `pie` y `gauge` quedan para una fase posterior (devuelven `null`).
 */
import type { HabitChartKind } from "../editor/habits";

export interface HabitChartSeries {
  name: string;
  color: string;
  /** Mismo largo que `dates`; `null` = hueco. */
  values: readonly (number | null)[];
}

export interface HabitChartData {
  dates: readonly string[];
  series: readonly HabitChartSeries[];
}

export interface HabitChartOptions {
  width?: number;
  height?: number;
  /** Objetivo diario dibujado como línea de referencia. */
  goal?: number;
  /** Etiqueta accesible del gráfico. */
  label?: string;
  /**
   * Línea/área: si un día no tiene dato, continúa el último valor en vez de
   * dejar un hueco (un 0 explícito siempre se dibuja). Por defecto `true`.
   */
  fillMissing?: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {}
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag) as SVGElementTagNameMap[K];
  for (const [name, value] of Object.entries(attrs)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

function habitMax(data: HabitChartData, goal = 0): number {
  let max = goal;
  for (const series of data.series) {
    for (const value of series.values) {
      if (value !== null && Number.isFinite(value)) max = Math.max(max, value);
    }
  }
  return max > 0 ? max : 1;
}

/** Gráfico de línea (`area` rellena bajo la curva). */
function renderLine(
  data: HabitChartData,
  options: HabitChartOptions,
  area: boolean
): SVGSVGElement {
  const width = options.width ?? 320;
  const height = options.height ?? 120;
  const pad = { top: 8, right: 8, bottom: 16, left: 8 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const max = habitMax(data, options.goal);
  const count = data.dates.length;

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", area ? "habit-chart-area" : "habit-chart-line");

  const x = (index: number): number =>
    pad.left + (count <= 1 ? innerWidth / 2 : (index / (count - 1)) * innerWidth);
  const y = (value: number): number =>
    pad.top + innerHeight - (Math.max(0, value) / max) * innerHeight;

  svg.appendChild(
    svgEl("line", {
      x1: pad.left,
      y1: pad.top + innerHeight,
      x2: width - pad.right,
      y2: pad.top + innerHeight,
      class: "habit-chart-axis",
    })
  );
  if (options.goal && options.goal > 0) {
    svg.appendChild(
      svgEl("line", {
        x1: pad.left,
        y1: y(options.goal),
        x2: width - pad.right,
        y2: y(options.goal),
        class: "habit-chart-goal",
      })
    );
  }

  for (const series of data.series) {
    const points: Array<{ x: number; y: number }> = [];
    let last: number | null = null;
    series.values.forEach((value, index) => {
      if (value !== null && Number.isFinite(value)) last = value;
      // Vacío ≠ 0: sin dato se continúa el último valor (por defecto); un 0
      // explícito se dibuja en la base.
      const effective = value === null && options.fillMissing !== false ? last : value;
      if (effective === null || !Number.isFinite(effective)) return;
      points.push({ x: x(index), y: y(effective) });
    });
    if (points.length === 0) continue;
    const d = points
      .map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
      .join(" ");
    if (area) {
      const baseline = pad.top + innerHeight;
      svg.appendChild(
        svgEl("path", {
          d: `${d} L${points[points.length - 1].x.toFixed(1)} ${baseline} L${points[0].x.toFixed(1)} ${baseline} Z`,
          fill: series.color,
          class: "habit-chart-area-path",
        })
      );
    }
    svg.appendChild(svgEl("path", { d, stroke: series.color, class: "habit-chart-line-path" }));
    for (const point of points) {
      svg.appendChild(
        svgEl("circle", {
          cx: point.x.toFixed(1),
          cy: point.y.toFixed(1),
          r: 2.5,
          fill: series.color,
          class: "habit-chart-point",
        })
      );
    }
  }
  return svg;
}

/** Barras verticales por día (una por serie, lado a lado). */
function renderBar(data: HabitChartData, options: HabitChartOptions): SVGSVGElement {
  const width = options.width ?? 320;
  const height = options.height ?? 120;
  const pad = { top: 8, right: 8, bottom: 16, left: 8 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const max = habitMax(data, options.goal);
  const count = Math.max(1, data.dates.length);
  const seriesCount = Math.max(1, data.series.length);
  const slot = innerWidth / count;
  const barWidth = Math.max(1, (slot * 0.7) / seriesCount);

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", "habit-chart-bar");
  svg.appendChild(
    svgEl("line", {
      x1: pad.left,
      y1: pad.top + innerHeight,
      x2: width - pad.right,
      y2: pad.top + innerHeight,
      class: "habit-chart-axis",
    })
  );
  data.series.forEach((series, seriesIndex) => {
    series.values.forEach((value, index) => {
      if (value === null || !Number.isFinite(value) || value <= 0) return;
      const barHeight = (value / max) * innerHeight;
      svg.appendChild(
        svgEl("rect", {
          x: (pad.left + index * slot + seriesIndex * barWidth + slot * 0.15).toFixed(1),
          y: (pad.top + innerHeight - barHeight).toFixed(1),
          width: barWidth.toFixed(1),
          height: barHeight.toFixed(1),
          rx: 1.5,
          fill: series.color,
          class: "habit-chart-bar",
        })
      );
    });
  });
  return svg;
}

/** Calendario del último mes con intensidad por día. */
function renderMonth(data: HabitChartData, options: HabitChartOptions): SVGSVGElement {
  const cell = 16;
  const gap = 3;
  const columns = 7;
  const series = data.series[0];
  const values = series?.values ?? [];
  const lastDate = data.dates[data.dates.length - 1] ?? new Date().toISOString().slice(0, 10);
  const monthPrefix = lastDate.slice(0, 7);
  const monthIndexes = data.dates
    .map((date, index) => ({ date, index }))
    .filter((entry) => entry.date.startsWith(monthPrefix));
  const first = monthIndexes[0];
  const daysInMonth = monthIndexes.length;
  const offset = first ? (new Date(`${first.date}T00:00:00Z`).getUTCDay() + 6) % 7 : 0; // lunes = 0
  const rows = Math.max(1, Math.ceil((offset + daysInMonth) / columns));
  const width = columns * (cell + gap) - gap;
  const height = rows * (cell + gap) - gap;
  const max = habitMax(data, options.goal);

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", "habit-chart-month");
  monthIndexes.forEach((entry, position) => {
    const raw = values[entry.index];
    const value = raw === undefined ? null : raw;
    const intensity = value === null ? 0 : Math.min(1, Math.max(0.08, value / max));
    const column = (offset + position) % columns;
    const rowIndex = Math.floor((offset + position) / columns);
    const rect = svgEl("rect", {
      x: column * (cell + gap),
      y: rowIndex * (cell + gap),
      width: cell,
      height: cell,
      rx: 3,
      fill: series?.color ?? "#3b82f6",
      "fill-opacity": value ? intensity.toFixed(2) : 0.08,
      class: "habit-chart-day",
    });
    rect.dataset.date = entry.date;
    rect.dataset.value = String(value ?? "");
    const title = svgEl("title");
    title.textContent = `${entry.date}: ${value ?? "sin dato"}`;
    rect.appendChild(title);
    svg.appendChild(rect);
  });
  return svg;
}

/** Coordenada polar en una caja SVG (y hacia abajo). */
function polar(cx: number, cy: number, radius: number, angle: number): { x: number; y: number } {
  return { x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) };
}

/** Arco de circunferencia entre dos ángulos (radianes). */
function arcPath(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polar(cx, cy, radius, startAngle);
  const end = polar(cx, cy, radius, endAngle);
  const large = Math.abs(endAngle - startAngle) > Math.PI ? 1 : 0;
  const sweep = endAngle >= startAngle ? 1 : 0;
  return `M${start.x.toFixed(2)} ${start.y.toFixed(2)} A${radius} ${radius} 0 ${large} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

/** Pastel: proporción de días activos (una serie) o total por serie. */
function renderPie(data: HabitChartData, options: HabitChartOptions): SVGSVGElement {
  const size = Math.min(options.width ?? 140, options.height ?? 140);
  const radius = size / 2 - 6;
  const cx = size / 2;
  const cy = size / 2;
  const svg = svgEl("svg", {
    viewBox: `0 0 ${size} ${size}`,
    width: size,
    height: size,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", "habit-chart-pie");

  const sumValues = (values: readonly (number | null)[]): number =>
    values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  const slices: Array<{ label: string; color: string; count: number }> =
    data.series.length > 1
      ? data.series.map((series) => ({
          label: series.name,
          color: series.color,
          count: sumValues(series.values),
        }))
      : (() => {
          const series = data.series[0];
          const active = series ? series.values.filter((value) => value !== null && value > 0).length : 0;
          return [
            { label: series?.name ?? "1", color: series?.color ?? "#3b82f6", count: active },
            { label: "0", color: "#94a3b8", count: Math.max(0, data.dates.length - active) },
          ];
        })();
  const total = slices.reduce<number>((sum, slice) => sum + slice.count, 0);

  if (total <= 0) {
    svg.appendChild(svgEl("circle", { cx, cy, r: radius, class: "habit-chart-pie-empty" }));
    return svg;
  }
  let angle = -Math.PI / 2;
  for (const slice of slices) {
    if (slice.count <= 0) continue;
    const next = angle + (slice.count / total) * Math.PI * 2;
    const wedge =
      slice.count === total
        ? svgEl("circle", { cx, cy, r: radius, fill: slice.color })
        : svgEl("path", {
            d: `${arcPath(cx, cy, radius, angle, next)} L${cx} ${cy} Z`,
            fill: slice.color,
          });
    wedge.classList.add("habit-chart-pie-slice");
    const title = svgEl("title");
    title.textContent = `${slice.label}: ${slice.count}`;
    wedge.appendChild(title);
    svg.appendChild(wedge);
    angle = next;
  }
  return svg;
}

/** Medidor semicircular: último valor frente al objetivo. */
function renderGauge(data: HabitChartData, options: HabitChartOptions): SVGSVGElement {
  const width = options.width ?? 200;
  const height = Math.round(width / 2) + 12;
  const cx = width / 2;
  const cy = height - 10;
  const radius = Math.min(width / 2 - 8, height - 18);
  const values = data.series[0]?.values ?? [];
  const last = [...values].reverse().find((value) => value !== null && Number.isFinite(value)) ?? 0;
  const goal = options.goal && options.goal > 0 ? options.goal : habitMax(data, 0);
  const ratio = Math.max(0, Math.min(1, last / goal));

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", "habit-chart-gauge");
  svg.appendChild(
    svgEl("path", {
      d: arcPath(cx, cy, radius, Math.PI, Math.PI * 2),
      class: "habit-chart-gauge-track",
    })
  );
  if (ratio > 0) {
    svg.appendChild(
      svgEl("path", {
        d: arcPath(cx, cy, radius, Math.PI, Math.PI + Math.PI * ratio),
        stroke: data.series[0]?.color ?? "#3b82f6",
        class: "habit-chart-gauge-value-path",
      })
    );
  }
  const label = svgEl("text", {
    x: cx,
    y: cy - 4,
    "text-anchor": "middle",
    class: "habit-chart-gauge-label",
  });
  label.textContent = `${last} / ${goal}`;
  svg.appendChild(label);
  return svg;
}

/** Barras apiladas: una columna por fecha y una franja por serie. */
function renderStackedBar(data: HabitChartData, options: HabitChartOptions): SVGSVGElement {
  const width = options.width ?? 320;
  const height = options.height ?? 120;
  const pad = { top: 8, right: 8, bottom: 16, left: 8 };
  const innerWidth = width - pad.left - pad.right;
  const innerHeight = height - pad.top - pad.bottom;
  const count = Math.max(1, data.dates.length);
  const slot = innerWidth / count;
  const barWidth = Math.max(1, slot * 0.7);
  const totals = data.dates.map((_, index) =>
    data.series.reduce((sum, series) => sum + Math.max(0, series.values[index] ?? 0), 0)
  );
  const max = Math.max(options.goal ?? 0, ...totals, 1);

  const svg = svgEl("svg", {
    viewBox: `0 0 ${width} ${height}`,
    width,
    height,
    role: "img",
    "aria-label": options.label ?? "Hábito",
  });
  svg.classList.add("habit-chart", "habit-chart-stacked");
  svg.appendChild(
    svgEl("line", {
      x1: pad.left,
      y1: pad.top + innerHeight,
      x2: width - pad.right,
      y2: pad.top + innerHeight,
      class: "habit-chart-axis",
    })
  );
  const base = pad.top + innerHeight;
  data.dates.forEach((date, index) => {
    let stack = 0;
    data.series.forEach((series) => {
      const value = Math.max(0, series.values[index] ?? 0);
      if (value <= 0) return;
      const barHeight = (value / max) * innerHeight;
      stack += barHeight;
      const rect = svgEl("rect", {
        x: (pad.left + index * slot + slot * 0.15).toFixed(1),
        y: (base - stack).toFixed(1),
        width: barWidth.toFixed(1),
        height: barHeight.toFixed(1),
        fill: series.color,
        class: "habit-chart-stack",
      });
      const title = svgEl("title");
      title.textContent = `${series.name}: ${value} · ${date}`;
      rect.appendChild(title);
      svg.appendChild(rect);
    });
  });
  return svg;
}

/** Renderer por tipo; `null` si el tipo aún no tiene implementación. */
export function renderHabitChart(
  kind: HabitChartKind,
  data: HabitChartData,
  options: HabitChartOptions = {}
): SVGSVGElement | null {
  switch (kind) {
    case "line":
      return renderLine(data, options, false);
    case "area":
      return renderLine(data, options, true);
    case "bar":
      return renderBar(data, options);
    case "stacked":
      return renderStackedBar(data, options);
    case "month":
      return renderMonth(data, options);
    case "pie":
      return renderPie(data, options);
    case "gauge":
      return renderGauge(data, options);
    default:
      return null;
  }
}
