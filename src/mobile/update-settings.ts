/**
 * Bloque de actualizaciones de la hoja de Ajustes de Mobile. Extraído de
 * `review-app.ts`; el servicio de actualización sigue en `services/updater.ts`.
 */
import {
  checkForUpdates,
  getCurrentVersion,
  getUpdatePlatform,
  installAvailableUpdate,
  subscribeUpdateState,
  type UpdateState,
} from "../services/updater";
import { formatBytes } from "../services/update-utils";

export interface UpdateSettingsRefs {
  updateBlock: HTMLElement;
  updateCurrentVersion: HTMLElement;
  updateAvailable: HTMLElement;
  updateNewVersion: HTMLElement;
  updateCheckButton: HTMLButtonElement;
  updateInstallButton: HTMLButtonElement;
  updateStatus: HTMLElement;
  updateProgress: HTMLProgressElement;
  updateProgressLabel: HTMLElement;
  updateNotesWrap: HTMLElement;
  updateNotes: HTMLElement;
}

export class UpdateSettingsView {
  private ready = false;
  private lastStatus: UpdateState["status"] = "idle";

  constructor(
    private readonly refs: UpdateSettingsRefs,
    private readonly showToast: (message: string) => void
  ) {}

  /** Suscribe la UI y cablea los botones (una sola vez). */
  init(): void {
    if (this.ready) return;
    this.ready = true;

    // En Android el actualizador descarga el APK y el backend lo guarda en
    // Descargas/SinNotas; la instalación sigue siendo manual. Solo se oculta
    // en plataformas sin flujo de actualización.
    if (getUpdatePlatform() === "unsupported") {
      this.refs.updateBlock.hidden = true;
      return;
    }

    void getCurrentVersion().then((version) => {
      if (version) this.refs.updateCurrentVersion.textContent = version;
    });

    subscribeUpdateState((state) => this.render(state));
    this.refs.updateCheckButton.addEventListener("click", () => {
      void checkForUpdates();
    });
    this.refs.updateInstallButton.addEventListener("click", () => {
      void installAvailableUpdate();
    });
  }

  render(state: UpdateState): void {
    const { refs } = this;
    refs.updateCurrentVersion.textContent = state.currentVersion || "—";
    refs.updateAvailable.hidden = !state.newVersion;
    refs.updateNewVersion.textContent = state.newVersion ?? "—";

    const busy = state.status === "checking" || state.status === "downloading";
    refs.updateCheckButton.disabled = busy;
    refs.updateCheckButton.textContent =
      state.status === "checking" ? "Buscando…" : "Buscar actualizaciones";
    refs.updateInstallButton.hidden = state.status !== "available";
    refs.updateInstallButton.disabled = busy;

    refs.updateStatus.textContent = state.message ?? "";
    refs.updateStatus.dataset.status = state.status;

    const showProgress =
      state.status === "downloading" ||
      (state.status === "ready" && state.progress !== null);
    refs.updateProgress.hidden = !showProgress;
    refs.updateProgressLabel.hidden = !showProgress;
    if (showProgress) {
      if (state.progress === null) refs.updateProgress.removeAttribute("value");
      else refs.updateProgress.value = state.progress;
      const percent = state.progress === null ? "" : ` · ${Math.round(state.progress * 100)} %`;
      refs.updateProgressLabel.textContent =
        state.totalBytes > 0
          ? `${formatBytes(state.receivedBytes)} / ${formatBytes(state.totalBytes)}${percent}`
          : `${formatBytes(state.receivedBytes)}${percent}`;
    }

    refs.updateNotesWrap.hidden = !state.notes;
    refs.updateNotes.textContent = state.notes;

    // Avisar una sola vez cuando termina la descarga o aparece un error, sin
    // tapar la interfaz con toasts repetidos en cada actualización de progreso.
    if (state.status !== this.lastStatus) {
      if ((state.status === "ready" || state.status === "error") && state.message) {
        this.showToast(state.message);
      }
      this.lastStatus = state.status;
    }
  }
}
