/**
 * Mantenimiento de progreso en Mobile: borrar historial, detectar y regenerar
 * archivos corruptos. Extraído de `review-app.ts` con un `Host`.
 */
import { translate } from "../i18n";
import {
  detectProgressProblems,
  progressMaintenanceBackend,
  repairProgressProblems,
} from "../store/progress-maintenance";

export interface MobileMaintenanceHost {
  /** Confirmación destructiva del usuario. */
  confirm(message: string): Promise<boolean>;
  /** Borra stats + ring del ámbito completo. */
  clearReviewHistory(): Promise<void>;
  getActiveRootPath(): string | null;
  /** Recarga stats de repaso y estado del Pomodoro desde disco. */
  reloadProgress(): Promise<void>;
  /** Repinta «Enfoque y repasos» si está abierto. */
  refreshFocusSection(): Promise<void>;
  showStatus(message: string): void;
  showToast(message: string): void;
}

export async function clearReviewLog(host: MobileMaintenanceHost): Promise<void> {
  const confirmed = await host.confirm(
    translate(
      "Se borrará el historial de repasos (.sinnotas/progress/reviews/YYYY/MM.txt y .sinnotas/progress/review-ring.txt), incluidos los registros de otros dispositivos. No se puede deshacer. Las propiedades FSRS de las notas no se modifican. No se toca Pomodoro."
    )
  );
  if (!confirmed) return;
  try {
    // Mismo `clearScope` que Desktop; ámbito `all`, sin backup.
    await host.clearReviewHistory();
  } catch (error) {
    console.error("No se pudo borrar el historial de repasos:", error);
    host.showToast(translate("No se pudo borrar el historial de repasos."));
    return;
  }
  // El borrado ya se hizo: un fallo al refrescar la vista no lo invalida.
  try {
    await host.refreshFocusSection();
  } catch (error) {
    console.error("No se pudo refrescar Enfoque tras borrar el historial:", error);
  }
  host.showToast(translate("Historial de repasos borrado."));
}

/** Mantenimiento: solo detecta sintaxis rota en stats mensuales y ring. */
export async function detectProgressCorruption(host: MobileMaintenanceHost): Promise<void> {
  try {
    const problems = await detectProgressProblems(
      progressMaintenanceBackend(host.getActiveRootPath())
    );
    const corrupt = problems.filter((problem) => problem.status === "corrupt").length;
    const message =
      corrupt === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos corruptos:")} ${corrupt}`;
    host.showStatus(message);
    host.showToast(message);
  } catch (error) {
    console.error("No se pudo detectar corrupción de progreso:", error);
    host.showToast(translate("No se pudo completar la detección."));
  }
}

/** Mantenimiento: regenera sintaxis rota; no recupera contadores perdidos. */
export async function repairProgressCorruption(host: MobileMaintenanceHost): Promise<void> {
  const confirmed = await host.confirm(
    translate(
      "La regeneración repara la sintaxis si los números sobreviven; NO recupera contadores perdidos."
    )
  );
  if (!confirmed) return;
  try {
    const report = await repairProgressProblems(
      progressMaintenanceBackend(host.getActiveRootPath())
    );
    if (report.errors.length > 0) console.error("Errores al regenerar progreso:", report.errors);
    // La regeneración ya terminó; si falla la recarga, se informa aparte.
    try {
      await host.reloadProgress();
    } catch (error) {
      console.error("No se pudo recargar el progreso tras regenerarlo:", error);
    }
    const message =
      report.repaired.length === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos regenerados:")} ${report.repaired.length}`;
    host.showStatus(message);
    host.showToast(
      report.errors.length > 0
        ? translate("No se pudo completar la regeneración.")
        : message
    );
  } catch (error) {
    console.error("No se pudo regenerar el progreso:", error);
    host.showToast(translate("No se pudo completar la regeneración."));
  }
}
