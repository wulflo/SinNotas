/**
 * «Datos de repaso» del panel Avanzado de Ajustes (Desktop): borrado de
 * estadísticas de repaso, historial de repasos y logs de minutos de enfoque.
 *
 * Se extrajo de `desktop.ts` con un `Host` para los stores y el refresco de
 * las vistas que muestran esos datos.
 */
import { translate } from "../i18n";
import type { FocusStatsDay } from "../editor/pomodoro-stats";
import type { LogDeleteScope } from "../store/log-scope";
import { showToast } from "../ui/toast";

export interface ReviewDataPanelHost {
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  /** Pide el ámbito de borrado de logs; null cancela. */
  confirmLogDeletion(message: string, title: string): Promise<LogDeleteScope | null>;
  /** Borra estadísticas + ring del ámbito elegido. */
  executeLogDeletion(scope: LogDeleteScope, year: number): Promise<void>;
  clearReviewStats(): Promise<void>;
  clearFocusScope(scope: LogDeleteScope): Promise<void>;
  /** Días de enfoque del año visible, para recalcular tras borrar. */
  getFocusStatsDays(): readonly FocusStatsDay[];
  setFocusStatsEntries(entries: readonly FocusStatsDay[]): void;
  getStatsYear(): number;
  renderFocusStatistics(): void;
  renderFlashcardHeatmap(): void;
  updateReviewHistoryButtons(): void;
}

let host: ReviewDataPanelHost | null = null;

function getHost(): ReviewDataPanelHost {
  if (!host) throw new Error("review-data-panel: falta configureReviewDataPanel()");
  return host;
}

export function configureReviewDataPanel(next: ReviewDataPanelHost): void {
  host = next;
  const h = () => getHost();

  document.getElementById("btn-clear-flashcard-stats")?.addEventListener("click", async () => {
    // F6.3: borra solo estadísticas de repaso; no toca ring, FSRS ni Pomodoro.
    const confirmed = await h().confirmAction(
      translate("Se borrarán las estadísticas de repaso. No se borrará el historial (ring de deshacer/rehacer), no se tocará Pomodoro y la programación FSRS de las tarjetas no se modificará. ¿Continuar?"),
      translate("Borrar estadísticas")
    );
    if (!confirmed) return;
    try {
      await h().clearReviewStats();
      h().renderFocusStatistics();
      h().renderFlashcardHeatmap();
      h().updateReviewHistoryButtons();

      showToast(translate("Estadísticas de repaso borradas."));
    } catch (error) {
      console.error("No se pudieron borrar las estadísticas de repaso:", error);
      showToast(translate("No se pudieron borrar las estadísticas de repaso."));
    }
  });

  document.getElementById("btn-clear-review-log")?.addEventListener("click", async () => {
    // F6.1: borra stats + ring por ámbito; sin backup; no toca FSRS ni Pomodoro.
    const scope = await h().confirmLogDeletion(
      translate("Se borrará el historial de repasos (.sinnotas/progress/reviews/YYYY/MM.txt y .sinnotas/progress/review-ring.txt), incluidos los registros de otros dispositivos del ámbito elegido. No se puede deshacer. Las propiedades FSRS de las notas no se modifican. No se toca Pomodoro."),
      translate("Borrar historial de repasos")
    );
    if (!scope) return;
    try {
      await h().executeLogDeletion(scope, new Date().getFullYear());
      // Refresca panel, heatmap, historial y contadores.

      h().renderFocusStatistics();
      h().updateReviewHistoryButtons();
      h().renderFlashcardHeatmap();
      showToast(translate("Historial de repasos borrado."));
    } catch (error) {
      console.error("No se pudo borrar el historial de repasos:", error);
      showToast(translate("No se pudo borrar el historial de repasos."));
    }
  });

  document.getElementById("btn-clear-focus-log")?.addEventListener("click", async () => {
    const scope = await h().confirmLogDeletion(
      translate("Se borrará .sinnotas/progress/focus/YYYY/MM.txt del ámbito elegido. No se puede deshacer. No toca las estadísticas de repaso ni la programación FSRS."),
      translate("Borrar logs de enfoque")
    );
    if (!scope) return;
    try {
      await h().clearFocusScope(scope);
      h().setFocusStatsEntries(scope === "all"
        ? []
        : h().getFocusStatsDays().filter((day) => day.date.startsWith(`${h().getStatsYear()}-`)));
      h().renderFocusStatistics();
      showToast(translate("Logs de enfoque borrados."));
    } catch (error) {
      console.error("No se pudieron borrar los logs de enfoque:", error);
      showToast(translate("No se pudieron borrar los logs de enfoque."));
    }
  });
}
