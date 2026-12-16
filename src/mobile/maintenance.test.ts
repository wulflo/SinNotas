import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const progress = vi.hoisted(() => ({
  backend: { list: vi.fn(), write: vi.fn() },
  backendFactory: vi.fn(),
  detect: vi.fn(),
  repair: vi.fn(),
}));

vi.mock("../store/progress-maintenance", () => ({
  progressMaintenanceBackend: progress.backendFactory,
  detectProgressProblems: progress.detect,
  repairProgressProblems: progress.repair,
}));

import {
  clearReviewLog,
  detectProgressCorruption,
  repairProgressCorruption,
  type MobileMaintenanceHost,
} from "./maintenance";

function createHost(overrides: Partial<MobileMaintenanceHost> = {}): MobileMaintenanceHost {
  return {
    confirm: vi.fn(async () => true),
    clearReviewHistory: vi.fn(async () => undefined),
    getActiveRootPath: vi.fn(() => "/vault"),
    reloadProgress: vi.fn(async () => undefined),
    refreshFocusSection: vi.fn(async () => undefined),
    showStatus: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  progress.backendFactory.mockReturnValue(progress.backend);
  progress.detect.mockResolvedValue([]);
  progress.repair.mockResolvedValue({ scanned: 0, corrupt: [], repaired: [], errors: [] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("clearReviewLog", () => {
  it("no borra nada si el usuario cancela", async () => {
    const confirm = vi.fn(async () => false);
    const clear = vi.fn(async () => undefined);
    const refresh = vi.fn(async () => undefined);
    const toast = vi.fn();
    const options = createHost({
      confirm,
      clearReviewHistory: clear,
      refreshFocusSection: refresh,
      showToast: toast,
    });

    await clearReviewLog(options);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(clear).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("borra el historial, refresca la sección y avisa", async () => {
    const clear = vi.fn(async () => undefined);
    const refresh = vi.fn(async () => undefined);
    const toast = vi.fn();
    const options = createHost({
      clearReviewHistory: clear,
      refreshFocusSection: refresh,
      showToast: toast,
    });

    await clearReviewLog(options);

    expect(clear).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.invocationCallOrder[0]).toBeLessThan(
      toast.mock.invocationCallOrder[0]
    );
    expect(toast).toHaveBeenCalledWith("Historial de repasos borrado.");
  });

  it("avisa si el borrado falla", async () => {
    const refresh = vi.fn(async () => undefined);
    const toast = vi.fn();
    const options = createHost({
      clearReviewHistory: vi.fn(async () => {
        throw new Error("boom");
      }),
      refreshFocusSection: refresh,
      showToast: toast,
    });

    await clearReviewLog(options);

    expect(console.error).toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("No se pudo borrar el historial de repasos.");
  });

  it("avisa si falla el refresco tras borrar", async () => {
    const toast = vi.fn();
    const options = createHost({
      refreshFocusSection: vi.fn(async () => {
        throw new Error("boom");
      }),
      showToast: toast,
    });

    await clearReviewLog(options);

    expect(console.error).toHaveBeenCalled();
    // El borrado ya se completó: el aviso es el de éxito, no el de fallo.
    expect(toast).toHaveBeenCalledWith("Historial de repasos borrado.");
    expect(toast).not.toHaveBeenCalledWith("No se pudo borrar el historial de repasos.");
  });
});

describe("detectProgressCorruption", () => {
  it("informa cuando no hay archivos corruptos", async () => {
    progress.detect.mockResolvedValue([
      { file: ".sinnotas/progress/reviews/2026/12.txt", kind: "review", status: "ok" },
      { file: ".sinnotas/progress/focus/2026/12.txt", kind: "focus", status: "missing" },
    ]);
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({
      getActiveRootPath: () => "/vault",
      showStatus: status,
      showToast: toast,
    });

    await detectProgressCorruption(options);

    expect(progress.backendFactory).toHaveBeenCalledWith("/vault");
    expect(progress.detect).toHaveBeenCalledWith(progress.backend);
    expect(status).toHaveBeenCalledWith("Sin archivos corruptos.");
    expect(toast).toHaveBeenCalledWith("Sin archivos corruptos.");
  });

  it("cuenta solo los archivos corruptos", async () => {
    progress.detect.mockResolvedValue([
      { file: "a.txt", kind: "review", status: "corrupt" },
      { file: "b.txt", kind: "focus", status: "corrupt" },
      { file: "c.txt", kind: "focus", status: "ok" },
    ]);
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({ showStatus: status, showToast: toast });

    await detectProgressCorruption(options);

    expect(status).toHaveBeenCalledWith("Archivos corruptos: 2");
    expect(toast).toHaveBeenCalledWith("Archivos corruptos: 2");
  });

  it("avisa si la detección falla", async () => {
    progress.detect.mockRejectedValue(new Error("boom"));
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({ showStatus: status, showToast: toast });

    await detectProgressCorruption(options);

    expect(console.error).toHaveBeenCalled();
    expect(status).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("No se pudo completar la detección.");
  });
});

describe("repairProgressCorruption", () => {
  it("no repara nada si el usuario cancela", async () => {
    const confirm = vi.fn(async () => false);
    const reload = vi.fn(async () => undefined);
    const options = createHost({ confirm, reloadProgress: reload });

    await repairProgressCorruption(options);

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(progress.repair).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it("informa cuando no había archivos corruptos", async () => {
    progress.repair.mockResolvedValue({ scanned: 3, corrupt: [], repaired: [], errors: [] });
    const reload = vi.fn(async () => undefined);
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({ reloadProgress: reload, showStatus: status, showToast: toast });

    await repairProgressCorruption(options);

    expect(progress.backendFactory).toHaveBeenCalledWith("/vault");
    expect(progress.repair).toHaveBeenCalledWith(progress.backend);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledWith("Sin archivos corruptos.");
    expect(toast).toHaveBeenCalledWith("Sin archivos corruptos.");
  });

  it("cuenta los archivos regenerados", async () => {
    progress.repair.mockResolvedValue({
      scanned: 2,
      corrupt: [],
      repaired: [
        { file: "a.txt", kind: "review", before: "x", after: "y", entries: 1 },
        { file: "b.txt", kind: "focus", before: "x", after: "y", entries: 2 },
      ],
      errors: [],
    });
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({ showStatus: status, showToast: toast });

    await repairProgressCorruption(options);

    expect(status).toHaveBeenCalledWith("Archivos regenerados: 2");
    expect(toast).toHaveBeenCalledWith("Archivos regenerados: 2");
  });

  it("avisa si hubo errores al regenerar", async () => {
    progress.repair.mockResolvedValue({
      scanned: 2,
      corrupt: [],
      repaired: [{ file: "a.txt", kind: "review", before: "x", after: "y", entries: 1 }],
      errors: ["b.txt: boom"],
    });
    const status = vi.fn();
    const toast = vi.fn();
    const options = createHost({ showStatus: status, showToast: toast });

    await repairProgressCorruption(options);

    expect(console.error).toHaveBeenCalledWith("Errores al regenerar progreso:", ["b.txt: boom"]);
    expect(status).toHaveBeenCalledWith("Archivos regenerados: 1");
    expect(toast).toHaveBeenCalledWith("No se pudo completar la regeneración.");
  });

  it("avisa si la regeneración falla", async () => {
    progress.repair.mockRejectedValue(new Error("boom"));
    const reload = vi.fn(async () => undefined);
    const toast = vi.fn();
    const options = createHost({ reloadProgress: reload, showToast: toast });

    await repairProgressCorruption(options);

    expect(console.error).toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("No se pudo completar la regeneración.");
  });
});
