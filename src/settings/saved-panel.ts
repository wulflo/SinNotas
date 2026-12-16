/**
 * Panel «Guardado» de Ajustes (Desktop): lista las notas con snapshots
 * activos, permite borrar los de una nota y abrir su historial.
 *
 * El historial y el formulario de snapshots viven en el editor de snapshots;
 * este panel solo los invoca a través del host.
 */
import { settingsElement } from "./settings-dom";
import { translate } from "../i18n";
import type { PageData, SnapshotActiveNote } from "../types";
import { formatSnapshotRemaining } from "../views/time-format";

export interface SavedPanelHost {
  isTauri(): boolean;
  listActiveSnapshotNotes(): Promise<SnapshotActiveNote[]>;
  deleteNoteSnapshots(notePath: string): Promise<void>;
  getCurrentPage(): PageData;
  refreshSnapshotState(): Promise<void>;
  refreshHistorySnapshots(): Promise<void>;
  closeSettings(): void;
  loadPage(title: string): void | Promise<void>;
  openHistoryModal(): void;
  confirmAction(message: string, confirmLabel: string): Promise<boolean>;
  showToast(message: string): void;
}

let host: SavedPanelHost | null = null;
let notesList: HTMLDivElement | null = null;

function getHost(): SavedPanelHost {
  if (!host) throw new Error("saved-panel: falta configureSavedPanel()");
  return host;
}

export function configureSavedPanel(next: SavedPanelHost): void {
  host = next;
  notesList = settingsElement("snapshot-active-notes-list") as HTMLDivElement | null;
  settingsElement("btn-open-snapshot-history")?.addEventListener("click", () => {
    getHost().closeSettings();
    getHost().openHistoryModal();
  });
}

export async function refreshSavedPanel(): Promise<void> {
  const h = getHost();
  if (!h.isTauri() || !notesList) {
    if (notesList) notesList.replaceChildren();
    return;
  }
  try {
    const notes = await h.listActiveSnapshotNotes();
    notesList.replaceChildren();
    if (notes.length === 0) {
      const empty = document.createElement("div");
      empty.className = "settings-help";
      empty.style.margin = "0";
      empty.textContent = translate("No hay notas con snapshots activos.");
      notesList.appendChild(empty);
      return;
    }
    for (const note of notes) {
      const row = document.createElement("div");
      row.className = "snapshot-note-row";

      const info = document.createElement("div");
      info.className = "snapshot-note-info";

      const title = document.createElement("div");
      title.className = "snapshot-note-title";
      title.title = note.notePath;
      title.textContent = note.noteTitle;

      const meta = document.createElement("div");
      meta.className = "snapshot-note-meta";
      const remaining = formatSnapshotRemaining(note.remainingMs);
      const versionLabel = translate(note.snapshotCount === 1 ? "versión guardada" : "versiones guardadas");
      meta.textContent = `${note.snapshotCount} ${versionLabel} · ${translate("Quedan")} ${remaining} · ${translate("Cada")} ${note.intervalHours} h`;

      info.append(title, meta);

      const actions = document.createElement("div");
      actions.className = "snapshot-note-actions";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "font-option-btn";
      openBtn.textContent = translate("Abrir historial de esta nota");
      openBtn.addEventListener("click", () => {
        h.closeSettings();
        void h.loadPage(note.noteTitle);
        setTimeout(() => h.openHistoryModal(), 200);
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "font-option-btn snapshot-danger";
      deleteBtn.textContent = translate("Borrar snapshots");
      deleteBtn.addEventListener("click", async () => {
        const confirmed = await h.confirmAction(
          `Borrar todas las versiones guardadas de "${note.noteTitle}". ¿Continuar?`,
          "Borrar"
        );
        if (!confirmed) return;
        try {
          await h.deleteNoteSnapshots(note.notePath);
          h.showToast(translate("Snapshots eliminados."));
          await refreshSavedPanel();
          if (h.getCurrentPage()?.path === note.notePath) {
            await h.refreshSnapshotState();
            await h.refreshHistorySnapshots();
          }
        } catch (error) {
          console.error("No se pudieron borrar los snapshots:", error);
          h.showToast(translate("No se pudieron borrar los snapshots."));
        }
      });

      actions.append(openBtn, deleteBtn);
      row.append(info, actions);
      notesList.appendChild(row);
    }
  } catch (error) {
    console.error("No se pudo listar los snapshots activos:", error);
    if (notesList) {
      notesList.replaceChildren();
      const errorEl = document.createElement("div");
      errorEl.className = "settings-help";
      errorEl.style.margin = "0";
      errorEl.textContent = "No se pudo cargar el seguimiento de snapshots.";
      notesList.appendChild(errorEl);
    }
  }
}
