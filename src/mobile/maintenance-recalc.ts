/**
 * Recálculo masivo de propiedades FSRS desde la hoja de Ajustes de Mobile.
 * Extraído de `review-app.ts`; el servicio por lotes sigue en
 * `views/flashcard-maintenance.ts`.
 */
import type { FSRSParameters } from "../editor/fsrs";
import { translate } from "../i18n";
import type { PageData } from "../types";
import {
  runFlashcardMaintenance,
  type FlashcardMaintenanceAction,
} from "../views/flashcard-maintenance";
import type { FlashcardsManager } from "../views/flashcards-manager";

export interface MaintenanceConfirmOptions {
  title: string;
  message: string;
  acceptLabel: string;
  danger: boolean;
}

export interface MaintenanceRecalcHost {
  isBusy(): boolean;
  getAction(): FlashcardMaintenanceAction;
  getAnchor(): "today" | "last-reviewed";
  confirm(options: MaintenanceConfirmOptions): Promise<boolean>;
  setBusy(busy: boolean): void;
  /** Habilita/deshabilita botón y campos del formulario. */
  setControlsDisabled(disabled: boolean): void;
  setStatus(message: string): void;
  getPages(): PageData[];
  getManager(): FlashcardsManager;
  resolveDeckParameters(page: PageData): FSRSParameters | undefined;
  savePage(page: PageData): Promise<void>;
  purgeCards(ids: string[]): Promise<void>;
  clearDueRecheck(): void;
  render(): void;
  showToast(message: string): void;
}

export async function applyFlashcardMaintenance(host: MaintenanceRecalcHost): Promise<void> {
  if (host.isBusy()) return;
  const action = host.getAction();

  if (action === "reset" || action === "convert" || action === "reschedule") {
    const messages: Record<string, string> = {
      reset: translate(
        "Se eliminará la programación FSRS de todas las tarjetas y volverán a contar como nuevas. El historial de repasos y las estadísticas se conservan. ¿Continuar?"
      ),
      convert: translate(
        "Se convertirán las tarjetas con datos de FSRS-4.5 al formato FSRS-7. Se conservan estabilidad, dificultad, repasos, lapsos y pasos de aprendizaje; el rastro rápido se aproxima como 0.8 × estabilidad. Las tarjetas que ya son FSRS-7 no se modifican. ¿Continuar?"
      ),
      reschedule: translate(
        "Se recalcularán intervalos y vencimientos de las tarjetas en repaso según la retención FSRS actual. ¿Continuar?"
      ),
    };
    // Diálogo propio de la app en vez del confirm nativo del WebView.
    const confirmed = await host.confirm({
      title: translate("Recalcular propiedades"),
      message: messages[action],
      acceptLabel: translate("Continuar"),
      danger: action === "reset",
    });
    if (!confirmed) return;
  }

  host.setBusy(true);
  host.setControlsDisabled(true);
  host.setStatus(translate("Procesando..."));

  try {
    const manager = host.getManager();
    const activeCard = manager.getCurrentCard();
    const preserve = activeCard
      ? { cardId: activeCard.id, revealed: manager.isRevealed() }
      : undefined;
    const result = await runFlashcardMaintenance({
      action,
      parameters: manager.getFSRSParameters(),
      resolveDeckParameters: (page) => host.resolveDeckParameters(page),
      pages: host.getPages(),
      manager,
      anchor: host.getAnchor(),
      now: new Date(),
      savePage: (page) => host.savePage(page),
      // F6.4: reset FSRS purga del ring esas tarjetas; no toca stats.
      purgeCards: (ids) => host.purgeCards(ids),
      onProgress: (progress) => {
        host.setStatus(
          `${translate("Procesando...")} ${progress.processed}/${progress.total} · ${progress.updatedCards} ${translate("actualizadas")}`
        );
      },
    });

    if (result.cancelled) {
      const message = translate("Recálculo cancelado.");
      host.setStatus(message);
      host.showToast(message);
      return;
    }

    if (result.updatedCards > 0) {
      // Conserva la tarjeta activa si sigue existiendo tras el reescaneo.
      host.clearDueRecheck();
      manager.scanVault(host.getPages(), "new-first", preserve);
      host.render();
    }

    let message =
      result.updatedCards > 0
        ? `${translate("Tarjetas actualizadas:")} ${result.updatedCards}`
        : translate("No había tarjetas que actualizar.");
    if (result.pastDueCards > 0) {
      message += ` ${translate("Aviso: algunas tarjetas quedan vencidas con el ancla actual. Usa «Desde hoy» para reprogramarlas desde ahora.")}`;
    }
    host.setStatus(message);
    host.showToast(message);
  } catch (error) {
    console.error("No se pudieron recalcular las propiedades de las tarjetas:", error);
    const message = translate("No se pudieron actualizar las propiedades de las tarjetas.");
    host.setStatus(message);
    host.showToast(message);
  } finally {
    host.setBusy(false);
    host.setControlsDisabled(false);
  }
}
