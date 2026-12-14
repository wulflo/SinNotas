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

export interface SnapshotFormValues {
  durationDays: number;
  intervalHours: number;
  maxPerDay: number;
}

export type SnapshotFormParse =
  | { ok: true; values: SnapshotFormValues }
  | { ok: false; error: string };

/** Valida los campos del formulario de snapshots (texto crudo de los inputs). */
export function parseSnapshotFormValues(input: {
  durationDays: string;
  intervalHours: string;
  maxPerDay: string;
  limitEnabled: boolean;
  maxDays: number;
}): SnapshotFormParse {
  const durationDays = Math.trunc(Number(input.durationDays));
  const intervalHours = Math.trunc(Number(input.intervalHours));
  const maxPerDay = input.limitEnabled ? Math.trunc(Number(input.maxPerDay)) : 0;

  if (!Number.isFinite(durationDays) || durationDays < 1 || durationDays > input.maxDays) {
    return { ok: false, error: translate("La duración debe estar entre 1 y 30 días.") };
  }
  if (!Number.isFinite(intervalHours) || intervalHours < 1 || intervalHours > 168) {
    return { ok: false, error: translate("El intervalo debe estar entre 1 y 168 horas.") };
  }
  if (input.limitEnabled && (!Number.isFinite(maxPerDay) || maxPerDay < 1 || maxPerDay > 96)) {
    return { ok: false, error: translate("El límite diario debe estar entre 1 y 96 snapshots.") };
  }
  return { ok: true, values: { durationDays, intervalHours, maxPerDay } };
}
