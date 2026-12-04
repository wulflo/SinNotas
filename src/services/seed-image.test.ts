// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  installSeedImage,
  SEED_IMAGE_ASSET_PATH,
  SEED_IMAGE_FILE_NAME,
  SEED_IMAGE_FLAG,
  SEED_IMAGE_URL,
  type SeedImageInstallOptions,
} from "./seed-image";

function stubFetch(ok: boolean) {
  const fetchMock = vi.fn(async () => ({
    ok,
    arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
  }) as unknown as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function deps(overrides: Partial<SeedImageInstallOptions> = {}): SeedImageInstallOptions {
  return {
    isTauri: false,
    saveImage: vi.fn(async () => {}),
    saveAttachment: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("instalación de la imagen semilla", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("pide la URL importada por Vite, con extensión .png", async () => {
    expect(SEED_IMAGE_URL.split("?")[0]).toMatch(/\.png$/);
    const fetchMock = stubFetch(true);
    const options = deps();
    await installSeedImage(options);
    expect(fetchMock).toHaveBeenCalledWith(SEED_IMAGE_URL);
  });

  it("respeta el guard de p-flashcards sin llegar a pedir la imagen", async () => {
    const fetchMock = stubFetch(true);
    await installSeedImage(deps({ hasSeedNote: () => false }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBeNull();
  });

  it("no marca el flag cuando la respuesta no es ok", async () => {
    stubFetch(false);
    const options = deps();
    await installSeedImage(options);
    expect(options.saveAttachment).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBeNull();
  });

  it("marca el flag tras guardar el attachment en web", async () => {
    stubFetch(true);
    const options = deps();
    await installSeedImage(options);
    expect(options.saveAttachment).toHaveBeenCalledWith(
      SEED_IMAGE_ASSET_PATH,
      expect.any(Blob)
    );
    expect(options.saveImage).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBe("1");
  });

  it("guarda en Tauri como imagen de la bóveda, no como attachment web", async () => {
    stubFetch(true);
    const options = deps({ isTauri: true });
    await installSeedImage(options);
    expect(options.saveImage).toHaveBeenCalledWith(
      SEED_IMAGE_FILE_NAME,
      expect.any(Uint8Array)
    );
    expect(options.saveAttachment).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBe("1");
  });

  it("con SAF no guarda ni marca el flag", async () => {
    stubFetch(true);
    const options = deps({ isTauri: true, skipNativeSave: true });
    await installSeedImage(options);
    expect(options.saveImage).not.toHaveBeenCalled();
    expect(options.saveAttachment).not.toHaveBeenCalled();
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBeNull();
  });

  it("no instala dos veces si el flag ya está puesto", async () => {
    localStorage.setItem(SEED_IMAGE_FLAG, "1");
    const fetchMock = stubFetch(true);
    await installSeedImage(deps());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("no marca el flag si falla el guardado y avisa", async () => {
    stubFetch(true);
    const onError = vi.fn();
    const options = deps({ saveAttachment: vi.fn(async () => { throw new Error("IndexedDB"); }), onError });
    await installSeedImage(options);
    expect(onError).toHaveBeenCalledWith(expect.any(Error));
    expect(localStorage.getItem(SEED_IMAGE_FLAG)).toBeNull();
  });
});
