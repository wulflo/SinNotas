/**
 * Exportación de notas como texto plano. La descarga nativa o del navegador
 * la aporta el `Host`; aquí viven el nombre saneado, el orden alfabético y el
 * flujo por lotes para no saturar la máquina con bóvedas enormes.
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

/**
 * Host de una exportación múltiple: añade la hidratación perezosa de cada nota
 * (Tauri arranca con metadatos), el progreso y la cesión del hilo entre lotes.
 */
export interface PagesExportHost extends PageExportHost {
  /** Carga el contenido completo de una nota; `null` si ya no existe. */
  loadPage?(page: PageData): Promise<PageData | null>;
  /** Cede el hilo entre lotes para que la UI siga respondiendo. */
  yieldControl?(): Promise<void> | void;
  /** Notas preparadas / total, para pintar el progreso de la precarga. */
  onProgress?(done: number, total: number): void;
}

/** Notas serializadas por lote antes de ceder el hilo. */
export const DEFAULT_EXPORT_BATCH_SIZE = 25;

function defaultYieldControl(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Orden alfabético (sin distinguir mayúsculas, con números naturales:
 * «Nota 2» antes que «Nota 10»). Es el orden por defecto del archivo exportado;
 * la vista puede sustituirlo por un orden manual.
 */
export function sortPagesForExport(pages: readonly PageData[]): PageData[] {
  return [...pages].sort((left, right) =>
    left.title.localeCompare(right.title, undefined, { sensitivity: "base", numeric: true })
  );
}

/**
 * Intercambia dos notas de posición (modo «por el elemento»): la arrastrada
 * ocupa el lugar del destino y el destino pasa al lugar de origen. Fuera de
 * rango o sin cambio devuelve una copia igual.
 */
export function swapPage(
  pages: readonly PageData[],
  from: number,
  to: number
): PageData[] {
  const next = [...pages];
  if (from === to || from < 0 || from >= next.length || to < 0 || to >= next.length) {
    return next;
  }
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * Inserta la nota arrastrada justo **debajo** del destino (modo «debajo del
 * elemento»), desplazando el resto. Fuera de rango o sin cambio devuelve una
 * copia igual.
 */
export function movePageBelow(
  pages: readonly PageData[],
  from: number,
  to: number
): PageData[] {
  const next = [...pages];
  if (from === to || from < 0 || from >= next.length || to < 0 || to >= next.length) {
    return next;
  }
  const [moved] = next.splice(from, 1);
  // Índice del destino una vez extraída la nota arrastrada.
  const targetIndex = from < to ? to - 1 : to;
  next.splice(targetIndex + 1, 0, moved);
  return next;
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

/** Nombre del archivo combinado al exportar una selección de notas. */
export function selectionExportFileName(count: number): string {
  return `SinNotas-${count}-notas.txt`;
}

/**
 * Exporta una o varias notas como texto plano **en el orden recibido** (la
 * vista decide: alfabético por defecto o manual). Con una sola delega en
 * `exportPageAsPlainText`; con varias genera **un único archivo combinado**
 * (cada nota conserva su título) para no encadenar diálogos nativos ni
 * descargas del navegador.
 *
 * Para bóvedas enormes se serializa por lotes: cada nota se hidrata, se
 * convierte a texto y se suelta (no se acumulan `PageData`), se cede el hilo
 * entre lotes y se informa del progreso. El pico de memoria es el texto final,
 * no el árbol de miles de notas.
 */
export async function exportPagesAsPlainText(
  pages: readonly PageData[],
  host: PagesExportHost,
  options: { batchSize?: number } = {}
): Promise<void> {
  if (pages.length === 0) return;

  if (pages.length === 1) {
    const loaded = host.loadPage ? await host.loadPage(pages[0]) : pages[0];
    if (loaded) await exportPageAsPlainText(loaded, host);
    return;
  }

  const batchSize = Math.max(1, Math.floor(options.batchSize ?? DEFAULT_EXPORT_BATCH_SIZE));
  const chunks: string[] = [];
  let prepared = 0;
  for (let start = 0; start < pages.length; start += batchSize) {
    const batch = pages.slice(start, start + batchSize);
    for (const page of batch) {
      const loaded = host.loadPage ? await host.loadPage(page) : page;
      if (loaded) {
        chunks.push(serializePageAsPlainText(loaded));
        prepared += 1;
      }
    }
    host.onProgress?.(prepared, pages.length);
    if (start + batchSize < pages.length) {
      await (host.yieldControl?.() ?? defaultYieldControl());
    }
  }

  const fileName = selectionExportFileName(prepared);
  const contents = chunks.join("\n");
  chunks.length = 0;
  if (host.saveNative) {
    const savedPath = await host.saveNative(contents, fileName);
    if (!savedPath) return;
    host.notify(`${prepared} páginas exportadas como texto plano.`);
    return;
  }
  host.download(contents, fileName);
  host.notify(`${prepared} páginas exportadas como ${fileName}.`);
}
