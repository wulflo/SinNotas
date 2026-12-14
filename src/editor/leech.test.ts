// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_LEECH_THRESHOLD,
  clearLeechFrontmatter,
  clearSuspendedFrontmatter,
  deckLeechAction,
  deckLeechThreshold,
  isSuspendedFrontmatter,
  markSuspendedFrontmatter,
  isSuspendedBlock,
  markSuspendedBlock,
  clearSuspendedBlock,
  normalizeLeechAction,
  readLeechAction,
  writeLeechAction,
  isLeechFrontmatter,
  isLeechLapses,
  markLeechFrontmatter,
  normalizeLeechThreshold,
  readLeechThreshold,
  writeLeechThreshold,
} from "./leech";

describe("leech", () => {
  beforeEach(() => localStorage.clear());

  it("normaliza el umbral entre 1 y 99", () => {
    expect(normalizeLeechThreshold(0)).toBe(1);
    expect(normalizeLeechThreshold(8.4)).toBe(8);
    expect(normalizeLeechThreshold(1000)).toBe(99);
    expect(normalizeLeechThreshold("x")).toBe(DEFAULT_LEECH_THRESHOLD);
  });

  it("persiste el umbral global y el mazo manda", () => {
    writeLeechThreshold(5);
    expect(readLeechThreshold()).toBe(5);
    expect(deckLeechThreshold({ leechThreshold: 3 })).toBe(3);
    expect(deckLeechThreshold(null)).toBe(5);
  });

  it("detecta cuando los lapsos alcanzan el umbral", () => {
    expect(isLeechLapses(7, 8)).toBe(false);
    expect(isLeechLapses(8, 8)).toBe(true);
    expect(isLeechLapses(12, 8)).toBe(true);
  });

  it("lee y escribe la propiedad en Markdown conservando el resto", () => {
    const marked = markLeechFrontmatter(["estado: leyendo", "leech:: true"]);
    expect(marked).toEqual(["estado: leyendo", "leech: true"]);
    expect(isLeechFrontmatter(marked)).toBe(true);
    // Formato antiguo tolerado y valor falso.
    expect(isLeechFrontmatter(["leech:: yes"])).toBe(true);
    expect(isLeechFrontmatter(["leech: false"])).toBe(false);
    expect(isLeechFrontmatter(["otra: cosa"])).toBe(false);
    expect(clearLeechFrontmatter(["a: b", "leech: true"])).toEqual(["a: b"]);
  });
});

describe("acción y suspensión", () => {
  it("persiste la acción de sanguijuela y el mazo manda", () => {
    writeLeechAction("suspend");
    expect(readLeechAction()).toBe("suspend");
    expect(deckLeechAction({ leechAction: "notify" })).toBe("notify");
    expect(deckLeechAction(null)).toBe("suspend");
    expect(normalizeLeechAction("otra")).toBe("notify");
  });

  it("marca y quita la suspensión de la nota", () => {
    const marked = markSuspendedFrontmatter(["leech: true"]);
    expect(marked).toEqual(["leech: true", "suspended: true"]);
    expect(isSuspendedFrontmatter(marked)).toBe(true);
    expect(isSuspendedFrontmatter(["suspended: false"])).toBe(false);
    expect(clearSuspendedFrontmatter(marked)).toEqual(["leech: true"]);
  });

  it("marca y quita la suspensión de una sola tarjeta en su bullet", () => {
    const marked = markSuspendedBlock("Pregunta #card\ncard-s:: 1");
    expect(marked).toBe("Pregunta #card\ncard-s:: 1\ncard-suspended:: true");
    expect(isSuspendedBlock(marked)).toBe(true);
    expect(isSuspendedBlock("card-suspended:: no")).toBe(false);
    expect(clearSuspendedBlock(marked)).toBe("Pregunta #card\ncard-s:: 1");
    // Marcar dos veces no duplica la propiedad.
    expect(markSuspendedBlock(marked)).toBe(marked);
  });
});
