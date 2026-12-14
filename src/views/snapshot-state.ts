/**
 * Texto de estado de los snapshots de una nota. Extraído de `desktop.ts` para
 * probarlo sin DOM.
 */
import { translate } from "../i18n";
import type { SnapshotState } from "../types";
import { formatSnapshotRemaining } from "./time-format";

/** Resume el estado en una línea legible (o el aviso de no disponible). */
export function describeSnapshotState(state: SnapshotState | null): string {
  if (!state) return translate("Snapshots no disponibles fuera de la aplicación.");
  if (state.clockAnomaly) {
    return translate("Snapshots en pausa: el reloj del sistema retrocedió.");
  }
  if (state.enabled && !state.expired) {
    const limit =
      state.maxPerDay > 0
        ? `${translate("máx.")} ${state.maxPerDay} ${translate("al día")}`
        : translate("sin límite diario");
    return [
      translate("Snapshots activos"),
      `${translate("quedan")} ${formatSnapshotRemaining(state.remainingMs)}`,
      `${translate("cada")} ${state.intervalHours} h`,
      limit,
    ].join(" · ");
  }
  if (state.expired) {
    return translate(
      "La ventana de snapshots expiró. Actívala de nuevo para seguir registrando versiones."
    );
  }
  return translate("Snapshots desactivados. Actívalos para registrar versiones automáticamente.");
}
