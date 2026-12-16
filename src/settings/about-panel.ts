/**
 * Panel «Acerca de» de Ajustes (Desktop): rellena la versión de la aplicación.
 * El overlay de Ajustes se desmonta al arrancar, así que el nodo se resuelve
 * al abrir el panel y no al configurar.
 */
import packageInfo from "../../package.json";

export interface AboutPanelHost {
  /** Nodo donde se escribe la versión, o null si el panel no está montado. */
  getVersionElement(): HTMLElement | null;
}

let host: AboutPanelHost | null = null;

export function configureAboutPanel(next: AboutPanelHost): void {
  host = next;
}

export function showAboutPanel(): void {
  const versionEl = host?.getVersionElement() ?? null;
  if (versionEl) versionEl.textContent = packageInfo.version;
}
