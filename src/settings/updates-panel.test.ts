// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { UpdateState } from "../services/updater";
import { formatBytes } from "../services/update-utils";
import { configureUpdatesPanel, initUpdateSettings } from "./updates-panel";

const fixture = `
  <div id="update-settings-section">
    <p id="update-settings-help"></p>
    <strong id="update-current-version">—</strong>
    <div id="update-available-row" hidden><strong id="update-new-version">—</strong></div>
    <button id="btn-check-updates"></button>
    <button id="btn-install-update" hidden></button>
    <div id="update-progress-wrap" hidden>
      <progress id="update-progress" max="1" value="0"></progress>
      <span id="update-progress-label"></span>
    </div>
    <p id="update-status"></p>
    <details id="update-notes-wrap" hidden><pre id="update-notes"></pre></details>
  </div>
`;

let listener: ((state: UpdateState) => void) | null = null;
const updater = {
  checkForUpdates: vi.fn(),
  detectInstallKind: vi.fn(async () => "appimage"),
  getCurrentVersion: vi.fn(async () => "0.8.0"),
  getStoreUpdateMessage: vi.fn(() => "Actualiza desde la tienda"),
  getUpdatePlatform: vi.fn((): "desktop" | "android" | "store" | "unsupported" => "desktop"),
  installAvailableUpdate: vi.fn(),
  subscribeUpdateState: vi.fn((next: (state: UpdateState) => void) => {
    listener = next;
  }),
};

const state = (overrides: Partial<UpdateState>): UpdateState => ({
  status: "idle",
  currentVersion: "0.8.0",
  newVersion: null,
  progress: null,
  receivedBytes: 0,
  totalBytes: 0,
  notes: null,
  message: null,
  ...overrides,
} as UpdateState);

beforeAll(async () => {
  document.body.innerHTML = fixture;
  configureUpdatesPanel({ updater });
  await initUpdateSettings();
});

describe("sección Actualizaciones", () => {
  it("pinta la versión instalada y muestra una actualización disponible", async () => {
    await vi.waitFor(() =>
      expect(document.getElementById("update-current-version")?.textContent).toBe("0.8.0")
    );
    listener?.(state({ status: "available", newVersion: "0.9.0", notes: "Notas de la versión", message: "Hay una versión nueva" }));
    expect((document.getElementById("update-available-row") as HTMLElement).hidden).toBe(false);
    expect(document.getElementById("update-new-version")?.textContent).toBe("0.9.0");
    expect((document.getElementById("btn-install-update") as HTMLElement).hidden).toBe(false);
    expect(document.getElementById("btn-install-update")?.textContent).toBe("Descargar e instalar");
    expect(document.getElementById("update-status")?.textContent).toBe("Hay una versión nueva");
    expect((document.getElementById("update-notes-wrap") as HTMLElement).hidden).toBe(false);
  });

  it("muestra el progreso de descarga con bytes y porcentaje", () => {
    listener?.(state({ status: "downloading", progress: 0.5, receivedBytes: 1024, totalBytes: 2048 }));
    expect((document.getElementById("update-progress-wrap") as HTMLElement).hidden).toBe(false);
    expect(document.getElementById("update-progress-label")?.textContent).toBe(
      `${formatBytes(1024)} / ${formatBytes(2048)} · 50 %`
    );
    expect((document.getElementById("btn-check-updates") as HTMLButtonElement).disabled).toBe(true);
    expect(document.getElementById("btn-check-updates")?.textContent).toBe("Buscar actualizaciones");
  });

  it("conecta los botones de buscar e instalar", () => {
    listener?.(state({ status: "idle" }));
    document.getElementById("btn-check-updates")?.click();
    expect(updater.checkForUpdates).toHaveBeenCalled();
    document.getElementById("btn-install-update")?.click();
    expect(updater.installAvailableUpdate).toHaveBeenCalled();
  });
});
