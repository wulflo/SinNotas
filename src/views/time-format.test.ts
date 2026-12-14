import { describe, expect, it } from "vitest";
import { formatDuration, formatSnapshotRemaining, timestampImageFileName } from "./time-format";

describe("formatDuration", () => {
  it("formatea segundos, minutos y horas", () => {
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(200)).toBe("3m 20s");
    expect(formatDuration(7500)).toBe("2h 5m");
  });

  it("acota negativos y valores no finitos", () => {
    expect(formatDuration(-5)).toBe("0s");
    expect(formatDuration(Number.NaN)).toBe("0s");
  });
});

describe("formatSnapshotRemaining", () => {
  it("formatea minutos, horas y días", () => {
    expect(formatSnapshotRemaining(45 * 60_000)).toBe("45 min");
    expect(formatSnapshotRemaining(3 * 3_600_000 + 20 * 60_000)).toBe("3 h 20 min");
    expect(formatSnapshotRemaining(50 * 3_600_000)).toBe("2 d 2 h");
    expect(formatSnapshotRemaining(48 * 3_600_000)).toBe("2 d");
  });

  it("acota negativos", () => {
    expect(formatSnapshotRemaining(-1000)).toBe("0 min");
  });
});

describe("timestampImageFileName", () => {
  it("genera un nombre único con marca de tiempo", () => {
    const now = new Date(2026, 11, 14, 15, 30, 45, 123);
    expect(timestampImageFileName("png", now)).toBe("img_20261214_153045123.png");
  });
});
