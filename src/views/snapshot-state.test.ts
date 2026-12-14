import { describe, expect, it } from "vitest";
import type { SnapshotState } from "../types";
import { describeSnapshotState } from "./snapshot-state";

function state(overrides: Partial<SnapshotState> = {}): SnapshotState {
  return {
    enabled: true,
    expired: false,
    clockAnomaly: false,
    remainingMs: 3 * 3_600_000,
    intervalHours: 4,
    maxPerDay: 8,
    storageFolder: "",
    ...overrides,
  } as SnapshotState;
}

describe("describeSnapshotState", () => {
  it("avisa cuando no está disponible", () => {
    expect(describeSnapshotState(null)).toContain("no disponibles");
  });

  it("resume el estado activo con límite y sin límite", () => {
    const active = describeSnapshotState(state());
    expect(active).toContain("Snapshots activos");
    expect(active).toContain("3 h");
    expect(active).toContain("cada 4 h");
    expect(active).toContain("8");
    expect(describeSnapshotState(state({ maxPerDay: 0 }))).toContain("sin límite diario");
  });

  it("distingue pausa por reloj, expirado y desactivado", () => {
    expect(describeSnapshotState(state({ clockAnomaly: true }))).toContain("reloj");
    expect(describeSnapshotState(state({ expired: true }))).toContain("expiró");
    expect(describeSnapshotState(state({ enabled: false }))).toContain("desactivados");
  });
});
