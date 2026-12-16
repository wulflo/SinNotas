/**
 * Sección «Actualizaciones» de Ajustes (Desktop): pinta el estado del
 * actualizador y conecta sus botones. La lógica de descarga e instalación vive
 * en `services/updater`; este módulo es solo su interfaz.
 */
import { formatBytes } from "../services/update-utils";
import type { UpdateState } from "../services/updater";

/** Servicio del actualizador que la UI consulta y comanda. */
export interface UpdatesService {
  checkForUpdates(): Promise<unknown> | void;
  detectInstallKind(): Promise<unknown> | void;
  getCurrentVersion(): Promise<string>;
  getStoreUpdateMessage(): string;
  getUpdatePlatform(): "desktop" | "android" | "store" | "unsupported";
  installAvailableUpdate(): Promise<unknown> | void;
  subscribeUpdateState(listener: (state: UpdateState) => void): void;
}

export interface UpdatesPanelHost {
  updater: UpdatesService;
}

let host: UpdatesPanelHost | null = null;
let updateSettingsReady = false;

let updateSettingsSection: HTMLElement | null = null;
let updateSettingsHelp: HTMLElement | null = null;
let updateCurrentVersion: HTMLElement | null = null;
let updateAvailableRow: HTMLElement | null = null;
let updateNewVersion: HTMLElement | null = null;
let btnCheckUpdates: HTMLButtonElement | null = null;
let btnInstallUpdate: HTMLButtonElement | null = null;
let updateProgressWrap: HTMLElement | null = null;
let updateProgress: HTMLProgressElement | null = null;
let updateProgressLabel: HTMLElement | null = null;
let updateStatus: HTMLElement | null = null;
let updateNotesWrap: HTMLDetailsElement | null = null;
let updateNotes: HTMLElement | null = null;

export function configureUpdatesPanel(next: UpdatesPanelHost): void {
  host = next;
  updateSettingsSection = document.getElementById("update-settings-section") as HTMLElement | null;
  updateSettingsHelp = document.getElementById("update-settings-help") as HTMLElement | null;
  updateCurrentVersion = document.getElementById("update-current-version") as HTMLElement | null;
  updateAvailableRow = document.getElementById("update-available-row") as HTMLElement | null;
  updateNewVersion = document.getElementById("update-new-version") as HTMLElement | null;
  btnCheckUpdates = document.getElementById("btn-check-updates") as HTMLButtonElement | null;
  btnInstallUpdate = document.getElementById("btn-install-update") as HTMLButtonElement | null;
  updateProgressWrap = document.getElementById("update-progress-wrap") as HTMLElement | null;
  updateProgress = document.getElementById("update-progress") as HTMLProgressElement | null;
  updateProgressLabel = document.getElementById("update-progress-label") as HTMLElement | null;
  updateStatus = document.getElementById("update-status") as HTMLElement | null;
  updateNotesWrap = document.getElementById("update-notes-wrap") as HTMLDetailsElement | null;
  updateNotes = document.getElementById("update-notes") as HTMLElement | null;
}

function getHost(): UpdatesPanelHost {
  if (!host) throw new Error("updates-panel: falta configureUpdatesPanel()");
  return host;
}

function renderUpdateState(state: UpdateState): void {
  if (!updateCurrentVersion || !updateAvailableRow || !updateNewVersion || !btnCheckUpdates ||
      !btnInstallUpdate || !updateProgressWrap || !updateProgress || !updateProgressLabel ||
      !updateStatus || !updateNotesWrap || !updateNotes) {
    return;
  }

  updateCurrentVersion.textContent = state.currentVersion || "—";
  updateAvailableRow.hidden = !state.newVersion;
  updateNewVersion.textContent = state.newVersion ?? "—";

  const busy = state.status === "checking" || state.status === "downloading";
  btnCheckUpdates.disabled = busy;
  btnCheckUpdates.textContent = state.status === "checking" ? "Buscando…" : "Buscar actualizaciones";
  btnInstallUpdate.hidden = state.status !== "available";
  btnInstallUpdate.disabled = busy;
  btnInstallUpdate.textContent =
    getHost().updater.getUpdatePlatform() === "android" ? "Descargar APK" : "Descargar e instalar";

  updateStatus.textContent = state.message ?? "";
  updateStatus.dataset.status = state.status;

  const showProgress =
    state.status === "downloading" || (state.status === "ready" && state.progress !== null);
  updateProgressWrap.hidden = !showProgress;
  if (showProgress) {
    if (state.progress === null) updateProgress.removeAttribute("value");
    else updateProgress.value = state.progress;
    const percent = state.progress === null ? "" : ` · ${Math.round(state.progress * 100)} %`;
    updateProgressLabel.textContent =
      state.totalBytes > 0
        ? `${formatBytes(state.receivedBytes)} / ${formatBytes(state.totalBytes)}${percent}`
        : `${formatBytes(state.receivedBytes)}${percent}`;
  }

  updateNotesWrap.hidden = !state.notes;
  updateNotes.textContent = state.notes;
}

export async function initUpdateSettings(): Promise<void> {
  if (updateSettingsReady || !updateSettingsSection) return;
  updateSettingsReady = true;
  const updater = getHost().updater;

  void updater.getCurrentVersion().then((version) => {
    if (updateCurrentVersion && version) updateCurrentVersion.textContent = version;
  });

  await updater.detectInstallKind();

  // En Android se descarga el APK y el backend lo guarda en
  // Descargas/SinNotas; la instalación es manual. Esto también cubre el
  // editor completo abierto desde la APK.

  // Snap, Flatpak y MSIX se actualizan desde la tienda. El actualizador de
  // Tauri no puede reemplazar esos paquetes (son de solo lectura y no usa la
  // tienda), así que se ocultan los botones en vez de ofrecer una acción que
  // fallaría.
  if (updater.getUpdatePlatform() === "store") {
    if (updateAvailableRow) updateAvailableRow.hidden = true;
    if (updateProgressWrap) updateProgressWrap.hidden = true;
    if (updateNotesWrap) updateNotesWrap.hidden = true;
    if (btnCheckUpdates) btnCheckUpdates.hidden = true;
    if (btnInstallUpdate) btnInstallUpdate.hidden = true;
    const message = updater.getStoreUpdateMessage();
    if (updateSettingsHelp) updateSettingsHelp.textContent = message;
    if (updateStatus) updateStatus.textContent = message;
    return;
  }

  if (updater.getUpdatePlatform() === "unsupported") {
    updateSettingsSection.hidden = true;
    return;
  }

  updater.subscribeUpdateState(renderUpdateState);
  btnCheckUpdates?.addEventListener("click", () => {
    void updater.checkForUpdates();
  });
  btnInstallUpdate?.addEventListener("click", () => {
    void updater.installAvailableUpdate();
  });
}
