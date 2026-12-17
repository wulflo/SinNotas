/**
 * Sección de mantenimiento del panel Avanzado de Ajustes (Desktop): borrado
 * global de snapshots, detección/regeneración de archivos de progreso y
 * recarga de la interfaz.
 *
 * Se extrajo de `desktop.ts` con un `Host` para la bóveda, los stores y los
 * refrescos de vistas.
 */
import { settingsElement } from "./settings-dom";
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import { splitBlockProperties } from "../editor/flashcard-markers";
import { writePinnedToFrontmatter } from "../store/pinned-frontmatter";
import {
  detectProgressProblems,
  progressMaintenanceBackend,
  repairProgressProblems,
} from "../store/progress-maintenance";

interface UnusedAttachmentsReport {
  scanned: number;
  removed: string[];
  kept: number;
  failed: string[];
}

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
  getPages(): PageData[];
  getCurrentPage(): PageData;
  setCurrentPage(page: PageData): void;
  savePage(page: PageData): Promise<void>;
  renderEditor(): void;
  renderSidebar(): void;
  flushPendingFileOperations(): Promise<void>;
}

let host: MaintenancePanelHost | null = null;

let btnDeleteAllSnapshots: HTMLButtonElement | null = null;
let btnDetectProgressCorruption: HTMLButtonElement | null = null;
let btnRepairProgressCorruption: HTMLButtonElement | null = null;
let progressMaintenanceStatus: HTMLElement | null = null;
let btnReloadApp: HTMLButtonElement | null = null;
let btnClearBulletProperties: HTMLButtonElement | null = null;
let btnCleanUnusedAttachments: HTMLButtonElement | null = null;
let unusedAttachmentsStatus: HTMLElement | null = null;
let btnClearCache: HTMLButtonElement | null = null;
let btnPurgeObsoletePaths: HTMLButtonElement | null = null;
let obsoletePathsStatus: HTMLElement | null = null;

/** Quita las propiedades de todos los bullets y las cuenta. */
function clearBlockProperties(blocks: BlockNode[]): number {
  let removed = 0;
  blocks.forEach((block) => {
    const { text, properties } = splitBlockProperties(block.content);
    removed += properties.length;
    block.content = text;
    removed += clearBlockProperties(block.children);
  });
  return removed;
}

function getHost(): MaintenancePanelHost {
  if (!host) throw new Error("maintenance-panel: falta configureMaintenancePanel()");
  return host;
}

export function configureMaintenancePanel(next: MaintenancePanelHost): void {
  host = next;
  btnDeleteAllSnapshots = settingsElement("btn-delete-all-snapshots") as HTMLButtonElement | null;
  btnDetectProgressCorruption = settingsElement("btn-detect-progress-corruption") as HTMLButtonElement | null;
  btnRepairProgressCorruption = settingsElement("btn-repair-progress-corruption") as HTMLButtonElement | null;
  progressMaintenanceStatus = settingsElement("progress-maintenance-status") as HTMLElement | null;
  btnReloadApp = settingsElement("btn-reload-app") as HTMLButtonElement | null;
  btnClearBulletProperties = settingsElement("btn-clear-bullet-properties") as HTMLButtonElement | null;
  btnCleanUnusedAttachments = settingsElement("btn-clean-unused-attachments") as HTMLButtonElement | null;
  unusedAttachmentsStatus = settingsElement("unused-attachments-status") as HTMLElement | null;
  btnClearCache = settingsElement("btn-clear-cache") as HTMLButtonElement | null;
  btnPurgeObsoletePaths = settingsElement("btn-purge-obsolete-paths") as HTMLButtonElement | null;
  obsoletePathsStatus = settingsElement("obsolete-paths-status") as HTMLElement | null;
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

  btnClearBulletProperties?.addEventListener("click", async () => {
    const confirmed = await h.confirmAction(
      "Se eliminarán las propiedades de todos los bullets y el Frontmatter de las páginas del vault activo. El texto de las notas y sus archivos se conservarán. ¿Continuar?",
      "Borrar propiedades"
    );
    if (!confirmed) return;

    const pages = h.getPages();
    let removedProperties = 0;
    pages.forEach((page) => {
      removedProperties += clearBlockProperties(page.blocks);
      // El estado de fijadas no es una propiedad del usuario: se conserva aunque
      // se borre el resto del frontmatter para no perderlo al reiniciar.
      const pinnedFrontmatter = writePinnedToFrontmatter([], page.pinned, page.pinnedAt);
      removedProperties += (page.frontmatter?.length || 0) - pinnedFrontmatter.length;
      page.frontmatter = pinnedFrontmatter;
    });

    try {
      await Promise.all(pages.map((page) => h.savePage(page)));
      const currentPage = h.getCurrentPage();
      if (currentPage) {
        h.setCurrentPage(h.getPages().find((page) => page.title === currentPage.title) || currentPage);
        h.renderEditor();
      }
      h.renderSidebar();
      h.showToast(`Se borraron ${removedProperties} propiedad(es) del vault.`);
    } catch (error) {
      console.error("No se pudieron guardar todas las notas tras borrar sus propiedades:", error);
      h.showToast("No se pudieron guardar todas las notas. Revisa la consola y el estado del vault.");
    }
  });

  btnCleanUnusedAttachments?.addEventListener("click", async () => {
    if (!h.isTauri()) {
      h.showToast("La limpieza de adjuntos requiere la aplicación de escritorio.");
      return;
    }

    const confirmed = await h.confirmAction(
      "Se revisarán todas las notas y se eliminarán de assets las imágenes que no estén referenciadas en ninguna página. Esta acción no se puede deshacer. ¿Continuar?",
      "Eliminar imágenes"
    );
    if (!confirmed) return;

    if (btnCleanUnusedAttachments) btnCleanUnusedAttachments.disabled = true;
    if (unusedAttachmentsStatus) unusedAttachmentsStatus.textContent = "Guardando notas antes de revisar los adjuntos…";
    try {
      await Promise.all(h.getPages().map((page) => h.savePage(page)));
      await h.flushPendingFileOperations();
      if (unusedAttachmentsStatus) unusedAttachmentsStatus.textContent = "Buscando imágenes no usadas…";
      const report = await h.invoke<UnusedAttachmentsReport>("delete_unused_attachments");
      const removedCount = report.removed.length;
      let message: string;
      if (report.scanned === 0) {
        message = "No se encontraron imágenes en la carpeta assets.";
      } else if (removedCount === 0) {
        message = `No hay imágenes sin usar: las ${report.scanned} imágenes de assets están referenciadas.`;
      } else {
        message = `Se eliminaron ${removedCount} de ${report.scanned} imágenes sin usar. Se conservaron ${report.kept}.`;
      }
      if (report.failed.length > 0) {
        message += ` No se pudieron borrar ${report.failed.length} archivo(s).`;
        console.error("No se pudieron eliminar algunos adjuntos:", report.failed);
      }
      if (unusedAttachmentsStatus) unusedAttachmentsStatus.textContent = message;
      h.showToast(removedCount > 0
        ? `Limpieza completada: ${removedCount} imagen(es) eliminada(s).`
        : "No había imágenes sin usar en assets.");
    } catch (error) {
      console.error("No se pudieron eliminar los adjuntos sin usar:", error);
      if (unusedAttachmentsStatus) unusedAttachmentsStatus.textContent = "No se pudo completar la limpieza de adjuntos.";
      h.showToast("No se pudieron eliminar los adjuntos sin usar. Revisa la consola.");
    } finally {
      if (btnCleanUnusedAttachments) btnCleanUnusedAttachments.disabled = false;
    }
  });

  btnClearCache?.addEventListener("click", async () => {
    const confirmed = await h.confirmAction(
      "Se borrarán los cachés web temporales y los datos de sesión de esta aplicación. Las notas, archivos y preferencias guardadas se conservarán.",
      "Borrar caché"
    );
    if (!confirmed) return;

    try {
      let deletedCount = 0;
      if ("caches" in window) {
        const cacheNames = await window.caches.keys();
        const deletedCaches = await Promise.all(
          cacheNames.map((cacheName) => window.caches.delete(cacheName))
        );
        deletedCount = deletedCaches.filter(Boolean).length;
      }
      sessionStorage.clear();
      h.showToast(
        `Caché temporal borrada${"caches" in window ? ` (${deletedCount} caché(s))` : ""}.`
      );
    } catch (error) {
      console.error("No se pudo borrar la caché temporal:", error);
      h.showToast("No se pudo borrar toda la caché temporal. Revisa la consola para más detalles.");
    }
  });

  if (btnPurgeObsoletePaths) {
    const purgeButton = btnPurgeObsoletePaths;
    purgeButton.addEventListener("click", async () => {
      if (!h.isTauri()) {
        h.showToast(translate("Esta limpieza solo está disponible en la aplicación de escritorio."));
        return;
      }
      const confirmed = await h.confirmAction(
        "Se eliminarán las rutas internas obsoletas de .sinnotas (historial antiguo de revisiones, caché incremental, índice antiguo de tarjetas, stats planas y estado del ring/Pomodoro ya migrados a la caché local). Las notas .md no se tocan. ¿Continuar?",
        "Limpiar rutas"
      );
      if (!confirmed) return;
      purgeButton.disabled = true;
      if (obsoletePathsStatus) obsoletePathsStatus.textContent = translate("Limpiando rutas obsoletas…");
      try {
        const removed = await h.invoke<string[]>("purge_obsolete_internal_paths");
        const message = `${translate("Rutas obsoletas limpiadas:")} ${removed.length}`;
        if (obsoletePathsStatus) obsoletePathsStatus.textContent = message;
        h.showToast(message);
      } catch (error) {
        console.error("No se pudieron limpiar las rutas obsoletas:", error);
        const message = translate("No se pudieron limpiar las rutas obsoletas. Revisa la consola.");
        if (obsoletePathsStatus) obsoletePathsStatus.textContent = message;
        h.showToast(message);
      } finally {
        purgeButton.disabled = false;
      }
    });
  }
}
