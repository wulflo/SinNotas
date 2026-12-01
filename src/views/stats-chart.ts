/**
 * Render compartido de las barras de estadísticas (Ajustes › Enfoque y la
 * sección «Enfoque y repasos» de Mobile). Desktop y Mobile usan el mismo
 * marcado y los mismos tokens para que los gráficos no se desincronicen.
 */
export function renderStatsChart(
  host: HTMLElement | null,
  values: number[],
  labels: string[],
  formatValue: (value: number) => string
): void {
  if (!host) return;
  const max = Math.max(1, ...values);
  host.replaceChildren();
  values.forEach((value, index) => {
    const row = document.createElement("div");
    row.className = "stats-bar-row";
    const label = document.createElement("span");
    label.className = "stats-bar-label";
    label.textContent = labels[index] ?? String(index);
    const track = document.createElement("span");
    track.className = "stats-bar-track";
    const fill = document.createElement("span");
    fill.className = "stats-bar-fill";
    fill.style.width = `${(value / max) * 100}%`;
    track.appendChild(fill);
    const amount = document.createElement("span");
    amount.className = "stats-bar-value";
    amount.textContent = formatValue(value);
    row.title = `${label.textContent}: ${amount.textContent}`;
    row.append(label, track, amount);
    host.appendChild(row);
  });
}
