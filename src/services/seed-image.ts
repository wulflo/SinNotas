import seedImageUrl from "../assets/seed-occlusion.png?url";

/** URL resuelta por Vite: con hash en producción, sin hash en desarrollo. */
export const SEED_IMAGE_URL = seedImageUrl;

export const SEED_IMAGE_FLAG = "sinnotas-seed-image-v1";
export const SEED_IMAGE_FILE_NAME = "seed-occlusion.png";
export const SEED_IMAGE_ASSET_PATH = "assets/seed-occlusion.png";

export interface SeedImageInstallOptions {
  isTauri: boolean;
  saveImage: (fileName: string, bytes: Uint8Array) => Promise<void>;
  saveAttachment: (path: string, blob: Blob) => Promise<void>;
  /** Solo Desktop: no tocar bóvedas que no incluyen las notas instaladas por defecto. */
  hasSeedNote?: () => boolean;
  /** Solo Mobile con SAF: no hay root de filesystem para `save_image`. */
  skipNativeSave?: boolean;
  /** Cada superficie conserva su mensaje de aviso. */
  onError?: (error: unknown) => void;
  flag?: string;
}

/**
 * Instala una sola vez la imagen de la tarjeta de oclusión incluida en las notas
 * semilla. La URL de la imagen es un import estático (`?url`) para que Vite la
 * reescriba con hash en los builds: `new URL(..., import.meta.url)` queda literal
 * en el chunk desktop y produce un 404 en producción.
 */
export async function installSeedImage(options: SeedImageInstallOptions): Promise<void> {
  const {
    isTauri,
    saveImage,
    saveAttachment,
    hasSeedNote,
    skipNativeSave = false,
    onError,
    flag = SEED_IMAGE_FLAG,
  } = options;
  try {
    if (localStorage.getItem(flag)) return;
    if (hasSeedNote && !hasSeedNote()) return;
    const response = await fetch(SEED_IMAGE_URL);
    if (!response.ok) return;
    const bytes = await response.arrayBuffer();
    if (isTauri) {
      if (skipNativeSave) return;
      await saveImage(SEED_IMAGE_FILE_NAME, new Uint8Array(bytes));
    } else {
      await saveAttachment(SEED_IMAGE_ASSET_PATH, new Blob([bytes], { type: "image/png" }));
    }
    localStorage.setItem(flag, "1");
  } catch (error) {
    onError?.(error);
  }
}
