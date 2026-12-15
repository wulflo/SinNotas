/**
 * Cinta de esferas del ribbon Mobile: se construye según el ancho real y se
 * tiñe por índice con el progreso de tarjetas y Pomodoro.
 */
export interface RibbonProgress {
  cards: number;
  pomodoro: number;
}

export class MobileRibbons {
  constructor(
    private readonly container: HTMLElement,
    private readonly progress: () => RibbonProgress
  ) {}

  /** Crea las esferas necesarias (alternando Pomodoro y tarjetas). */
  build(): void {
    const host = this.container.querySelector<HTMLElement>("[data-ribbon-row]");
    if (!host) return;

    const rebuild = (): void => {
      // Ancho real de la fila (la cápsula incluye el contador a la izquierda).
      const width = host.clientWidth;
      // Parejas grande+pequeña: ~24 px por par, redondeado a huecos de 11 px.
      const slots = Math.max(4, Math.floor((width - 32) / 16));
      host.replaceChildren();
      let pomodoroIndex = 0;
      let cardsIndex = 0;
      for (let slot = 0; slot < slots; slot += 1) {
        const isPomodoro = slot % 2 === 0;
        const bead = document.createElement("span");
        bead.className = `ribbon-bead ribbon-bead--${isPomodoro ? "pomodoro" : "cards"}`;
        bead.dataset.kind = isPomodoro ? "pomodoro" : "cards";
        bead.dataset.index = String(isPomodoro ? pomodoroIndex++ : cardsIndex++);
        host.appendChild(bead);
      }
      this.update();
    };

    rebuild();
    // Primera pasada tras el layout (al construir, la fila aún mide 0).
    requestAnimationFrame(rebuild);
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(rebuild).observe(host);
    }
  }

  /** Tiñe por índice cada tipo de esfera con su propio progreso. */
  update(): void {
    const values = this.progress();
    const paint = (kind: "cards" | "pomodoro", value: number): void => {
      const beads = [
        ...this.container.querySelectorAll<HTMLElement>(`[data-kind="${kind}"]`),
      ];
      const filled = Math.round(Math.max(0, Math.min(1, value)) * beads.length);
      beads.forEach((bead) => {
        bead.classList.toggle("is-filled", Number(bead.dataset.index) < filled);
      });
    };
    paint("cards", values.cards);
    paint("pomodoro", values.pomodoro);
  }
}
