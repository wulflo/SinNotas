import { describe, expect, it, vi } from "vitest";
import { FlashcardsManager } from "../views/flashcards-manager";
import {
  applyFlashcardMaintenance,
  type MaintenanceRecalcHost,
} from "./maintenance-recalc";

function host(overrides: Partial<MaintenanceRecalcHost> = {}): MaintenanceRecalcHost {
  return {
    isBusy: () => false,
    getAction: () => "due-dates",
    getAnchor: () => "today",
    confirm: vi.fn(async () => true),
    setBusy: vi.fn(),
    setControlsDisabled: vi.fn(),
    setStatus: vi.fn(),
    getPages: () => [],
    getManager: () => new FlashcardsManager(),
    resolveDeckParameters: () => undefined,
    savePage: vi.fn(async () => undefined),
    purgeCards: vi.fn(async () => undefined),
    clearDueRecheck: vi.fn(),
    render: vi.fn(),
    showToast: vi.fn(),
    ...overrides,
  };
}

describe("applyFlashcardMaintenance", () => {
  it("no hace nada si está ocupado", async () => {
    const getAction = vi.fn();
    const options = host({ isBusy: () => true, getAction });
    await applyFlashcardMaintenance(options);
    expect(getAction).not.toHaveBeenCalled();
  });

  it("pide confirmación en acciones destructivas y respeta el cancelar", async () => {
    const options = host({ getAction: () => "reset", confirm: vi.fn(async () => false) });
    await applyFlashcardMaintenance(options);
    expect(options.confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }));
    expect(options.setBusy).not.toHaveBeenCalled();
  });

  it("ejecuta el recálculo y restaura los controles", async () => {
    const options = host();
    await applyFlashcardMaintenance(options);
    expect(options.setBusy).toHaveBeenNthCalledWith(1, true);
    expect(options.setBusy).toHaveBeenLastCalledWith(false);
    expect(options.setControlsDisabled).toHaveBeenNthCalledWith(1, true);
    expect(options.setControlsDisabled).toHaveBeenLastCalledWith(false);
    expect(options.showToast).toHaveBeenCalled();
    expect(options.setStatus).toHaveBeenCalled();
  });
});
