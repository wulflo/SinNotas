/**
 * Sección de mantenimiento del panel Avanzado de Ajustes (Desktop): borrado
 * global de snapshots, detección/regeneración de archivos de progreso y
 * recarga de la interfaz.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la bóveda, los stores y los
 * refrescos de vistas.
 */
import { translate } from "../i18n";
import {
  detectProgressProblems,
  progressMaintenanceBackend,
  repairProgressProblems,
} from "../store/progress-maintenance";

export interface MaintenancePanelHost {
  isTauri(): boolean;
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  getActiveRootPath(): string | null;
  getCurrentPagePath(): string | null;
  refreshSavedPanel(): Promise<void>;
  refreshSnapshotState(): Promise<void>;
  refreshHistorySnapshots(): Promise<void>;
  reloadReviewProgress(): Promise<void>;
  loadPomodoroStore(): Promise<void>;
  renderFocusStatistics(): void;
  renderFlashcardHeatmap(): void;
  reloadApp(): void;
  showToast(message: string): void;
}

let host: MaintenancePanelHost | null = null;

let btnDeleteAllSnapshots: HTMLButtonElement | null = null;
let btnDetectProgressCorruption: HTMLButtonElement | null = null;
let btnRepairProgressCorruption: HTMLButtonElement | null = null;
let progressMaintenanceStatus: HTMLElement | null = null;
let btnReloadApp: HTMLButtonElement | null = null;

function getHost(): MaintenancePanelHost {
  if (!host) throw new Error("maintenance-panel: falta configureMaintenancePanel()");
  return host;
}

export function configureMaintenancePanel(next: MaintenancePanelHost): void {
  host = next;
  btnDeleteAllSnapshots = document.getElementById("btn-delete-all-snapshots") as HTMLButtonElement | null;
  btnDetectProgressCorruption = document.getElementById("btn-detect-progress-corruption") as HTMLButtonElement | null;
  btnRepairProgressCorruption = document.getElementById("btn-repair-progress-corruption") as HTMLButtonElement | null;
  progressMaintenanceStatus = document.getElementById("progress-maintenance-status") as HTMLElement | null;
  btnReloadApp = document.getElementById("btn-reload-app") as HTMLButtonElement | null;
  wireMaintenanceActions();
}

function reportProgressMaintenance(corrupt: number, repaired: number): void {
  if (!progressMaintenanceStatus) return;
  if (corrupt === 0 && repaired === 0) {
    progressMaintenanceStatus.textContent = translate("Sin archivos corruptos.");
  } else if (repaired > 0) {
    progressMaintenanceStatus.textContent = `${translate("Archivos regenerados:")} ${repaired}`;
  } else {
    progressMaintenanceStatus.textContent = `${translate("Archivos corruptos:")} ${corrupt}`;
  }
}

function wireMaintenanceActions(): void {
  const h = getHost();

  btnDeleteAllSnapshots?.addEventListener("click", async () => {
    if (!h.isTauri()) {
      h.showToast(translate("Los snapshots solo están disponibles en la aplicación de escritorio."));
      return;
    }
    const confirmed = await h.confirmAction(
      "Se borrarán todas las versiones guardadas de todas las notas en .sinnotas/chronos/. Las notas originales no se tocarán. ¿Continuar?",
      "Borrar todos"
    );
    if (!confirmed) return;

    if (btnDeleteAllSnapshots) btnDeleteAllSnapshots.disabled = true;
    try {
      await h.invoke<number>("delete_all_snapshots");
      h.showToast(translate("Todos los snapshots fueron eliminados."));
      await h.refreshSavedPanel();
      if (h.getCurrentPagePath()) {
        await h.refreshSnapshotState();
        await h.refreshHistorySnapshots();
      }
    } catch (error) {
      console.error("No se pudieron borrar todos los snapshots:", error);
      h.showToast(translate("No se pudieron borrar los snapshots."));
    } finally {
      if (btnDeleteAllSnapshots) btnDeleteAllSnapshots.disabled = false;
    }
  });

  btnDetectProgressCorruption?.addEventListener("click", async () => {
    if (btnDetectProgressCorruption) btnDetectProgressCorruption.disabled = true;
    try {
      const problems = await detectProgressProblems(progressMaintenanceBackend(h.getActiveRootPath() ?? null));
      const corrupt = problems.filter((problem) => problem.status === "corrupt").length;
      reportProgressMaintenance(corrupt, 0);
      h.showToast(corrupt === 0
        ? translate("Sin archivos corruptos.")
        : `${translate("Archivos corruptos:")} ${corrupt}`);
    } catch (error) {
      console.error("No se pudo detectar corrupción de progreso:", error);
      h.showToast(translate("No se pudo completar la detección."));
    } finally {
      if (btnDetectProgressCorruption) btnDetectProgressCorruption.disabled = false;
    }
  });

  btnRepairProgressCorruption?.addEventListener("click", async () => {
    const confirmed = await h.confirmAction(
      translate("La regeneración repara la sintaxis si los números sobreviven; NO recupera contadores perdidos."),
      translate("Regenerar archivos de progreso")
    );
    if (!confirmed) return;
    if (btnRepairProgressCorruption) btnRepairProgressCorruption.disabled = true;
    try {
      const report = await repairProgressProblems(progressMaintenanceBackend(h.getActiveRootPath() ?? null));
      if (report.errors.length > 0) console.error("Errores al regenerar progreso:", report.errors);
      await h.reloadReviewProgress();
      await h.loadPomodoroStore();
      h.renderFocusStatistics();
      h.renderFlashcardHeatmap();
      reportProgressMaintenance(report.corrupt.length, report.repaired.length);
      h.showToast(report.errors.length > 0
        ? translate("No se pudo completar la regeneración.")
        : report.repaired.length === 0
          ? translate("Sin archivos corruptos.")
          : `${translate("Archivos regenerados:")} ${report.repaired.length}`);
    } catch (error) {
      console.error("No se pudo regenerar el progreso:", error);
      h.showToast(translate("No se pudo completar la regeneración."));
    } finally {
      if (btnRepairProgressCorruption) btnRepairProgressCorruption.disabled = false;
    }
  });

  btnReloadApp?.addEventListener("click", async () => {
    const confirmed = await h.confirmAction(
      "La interfaz se recargará. Las notas guardadas no se modificarán.",
      "Recargar"
    );
    if (!confirmed) return;
    h.reloadApp();
  });
}
