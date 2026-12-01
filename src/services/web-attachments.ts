/**
 * Imágenes del modo web (sin Tauri): se guardan como blobs en IndexedDB y el
 * bloque Markdown apunta a `assets/...`, la misma carpeta que en escritorio.
 * Así el editor nunca muestra base64 y las notas son portables entre modos.
 */

const DB_NAME = "sinnotas-web-attachments";
const STORE = "files";
const PREFIX = "assets/";
const memory = new Map<string, Blob>();
const objectUrls = new Map<string, string>();

export function isWebAttachmentSource(source: string): boolean {
  return source.trim().toLowerCase().startsWith(PREFIX);
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

export async function saveWebAttachment(file: File, extension: string): Promise<string> {
  const unique = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `${PREFIX}img_${unique}.${extension.replace(/^\./, "").toLowerCase()}`;
  const blob = file.slice(0, file.size, file.type || `image/${extension}`);
  memory.set(path, blob);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(blob, path);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  }
  return path;
}

/**
 * Guarda un attachment en una ruta conocida (`assets/...`) en lugar de
 * inventar un nombre único. La usan los archivos que acompañan a las notas
 * instaladas por defecto, que deben apuntar siempre a la misma ruta.
 */
export async function saveWebAttachmentAt(path: string, blob: Blob): Promise<void> {
  if (!isWebAttachmentSource(path)) {
    throw new Error(`Ruta de attachment no válida: ${path}`);
  }
  const cached = objectUrls.get(path);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrls.delete(path);
  }
  memory.set(path, blob);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
  db.close();
}

export async function getWebAttachmentUrl(source: string): Promise<string | null> {
  const path = source.trim();
  if (!isWebAttachmentSource(path)) return null;
  const cached = objectUrls.get(path);
  if (cached) return cached;
  let blob = memory.get(path) ?? null;
  if (!blob) {
    const db = await openDb();
    if (db) {
      blob = await new Promise<Blob | null>((resolve) => {
        const request = db.transaction(STORE, "readonly").objectStore(STORE).get(path);
        request.onsuccess = () => resolve((request.result as Blob | undefined) ?? null);
        request.onerror = () => resolve(null);
      });
      db.close();
    }
  }
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  objectUrls.set(path, url);
  return url;
}
