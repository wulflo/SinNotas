/**
 * Cuentas del Pomodoro compartidas por Desktop y Mobile.
 *
 * Antes el "verdiado" se dibujaba con un `conic-gradient` sobre la caja de la
 * píldora y una máscara de 34 círculos. El ángulo del degradado no sigue el
 * orden de las cuentas por el perímetro (las de arriba y las de abajo caen en
 * ángulos distintos), así que el color parecía aleatorio. Aquí cada cuenta
 * tiene un índice y un factor de relleno derivado del tiempo transcurrido.
 */

export const POMODORO_BEAD_COUNT = 34;

/** Número de cuentas del frente que se difuminan hasta la punta del arco. */
const TIP_LENGTH = 6;

/**
 * Cuánto se tiñe una cuenta (0 = color base, 1 = verde pleno).
 * Puro y monótono: con el mismo progreso, las cuentas anteriores siempre
 * están al menos tan teñidas como las posteriores.
 */
export function beadFillRatio(
  index: number,
  progress: number,
  count = POMODORO_BEAD_COUNT
): number {
  if (index < 0 || index >= count) return 0;
  const head = Math.max(0, Math.min(1, progress)) * count;
  const distance = head - index;
  if (distance <= 0) return 0;
  return Math.min(1, distance / TIP_LENGTH);
}

/**
 * Punto de una cuenta sobre el perímetro de una cápsula de `width × height`.
 * Se reparte por longitud de arco: los tramos rectos y los dos semicírculos
 * tienen la misma separación aparente.
 */
export function beadPosition(
  index: number,
  width = 220,
  height = 58,
  count = POMODORO_BEAD_COUNT
): { x: number; y: number } {
  const radius = height / 2;
  const straight = Math.max(0, width - height);
  const cap = Math.PI * radius;
  const perimeter = 2 * straight + 2 * cap;
  const step = perimeter / count;
  let distance = ((index % count) + count) % count * step;

  // Arriba, de izquierda a derecha.
  if (distance <= straight) return { x: radius + distance, y: 0 };
  distance -= straight;

  // Tapa derecha, de -90° a 90°.
  if (distance <= cap) {
    const angle = -Math.PI / 2 + distance / radius;
    return { x: radius + straight + radius * Math.cos(angle), y: radius + radius * Math.sin(angle) };
  }
  distance -= cap;

  // Abajo, de derecha a izquierda.
  if (distance <= straight) return { x: radius + straight - distance, y: height };
  distance -= straight;

  // Tapa izquierda, de 90° a 270°.
  const angle = Math.PI / 2 + distance / radius;
  return { x: radius + radius * Math.cos(angle), y: radius + radius * Math.sin(angle) };
}

/** Crea las 34 cuentas una sola vez en el contenedor dado. */
export function buildPomodoroBeads(host: HTMLElement | null, width = 220, height = 58): void {
  if (!host) return;
  host.replaceChildren();
  for (let index = 0; index < POMODORO_BEAD_COUNT; index += 1) {
    const { x, y } = beadPosition(index, width, height);
    const bead = document.createElement("span");
    bead.className = "pomodoro-bead";
    bead.dataset.bead = String(index);
    bead.style.left = `${(x / width) * 100}%`;
    bead.style.top = `${(y / height) * 100}%`;
    host.appendChild(bead);
  }
}

/**
 * Actualiza las cuentas según el progreso (0..1). El virado es **escalonado**:
 * cada cuenta cambia de golpe al color final cuando el frente la alcanza, sin
 * tonos intermedios (mezclar rojo y verde en sRGB daba un marrón que parecía
 * "más rojo"). Los colores base/final los fija CSS según el modo:
 * enfoque rojo→verde, progresivo azul→verde, descanso verde→rojo.
 */
export function renderPomodoroBeads(host: HTMLElement | null, progress: number): void {
  if (!host) return;
  const clamped = Math.max(0, Math.min(1, progress));
  host.querySelectorAll<HTMLElement>("[data-bead]").forEach((bead) => {
    const index = Number(bead.dataset.bead);
    bead.classList.toggle("is-filled", beadFillRatio(index, clamped) > 0);
    bead.style.removeProperty("--bead-color");
  });
}
