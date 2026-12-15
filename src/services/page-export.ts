/**
 * Exportación de una nota como texto plano. La descarga nativa o del navegador
 * la aporta el `Host`; aquí vive el nombre saneado y el flujo.
 */
import { serializePageAsPlainText } from "../store/export";
import type { PageData } from "../types";

/** Nombre de archivo `.txt` seguro para el sistema (título saneado). */
export function exportFileName(title: string): string {
  return `${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_") || "pagina"}.txt`;
}

export interface PageExportHost {
  /** Diálogo nativo; devuelve la ruta guardada o `null` si se canceló. */
  saveNative?(contents: string, fileName: string): Promise<string | null>;
  /** Descarga del navegador (web). */
  download(contents: string, fileName: string): void;
  notify(message: string): void;
}

export async function exportPageAsPlainText(
  page: PageData,
  host: PageExportHost
): Promise<void> {
  const fileName = exportFileName(page.title);
  const contents = serializePageAsPlainText(page);
  if (host.saveNative) {
    const savedPath = await host.saveNative(contents, fileName);
    if (!savedPath) return;
    host.notify("Página exportada como texto plano.");
    return;
  }
  host.download(contents, fileName);
  host.notify(`Página exportada como ${fileName}.`);
}
