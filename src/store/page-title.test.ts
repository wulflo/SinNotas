import { describe, expect, it } from "vitest";
import { validatePageTitle } from "./page-title";

const pages = [
  { id: "p1", title: "Rust Core" },
  { id: "p2", title: "Diario → 2026" },
];

describe("validatePageTitle", () => {
  it("rechaza vacío y caracteres inválidos", () => {
    expect(validatePageTitle("  ", "p1", pages)).toBe("El nombre no puede estar vacío.");
    expect(validatePageTitle("a/b", "p1", pages)).toContain("no puede contener");
  });

  it("rechaza duplicados sin distinguir mayúsculas y permite el mismo id", () => {
    expect(validatePageTitle("rust core", "p2", pages)).toContain("Ya existe");
    expect(validatePageTitle("Rust Core", "p1", pages)).toBeNull();
    expect(validatePageTitle("Otra nota", "p1", pages)).toBeNull();
  });

  it("acepta el separador de mazos", () => {
    expect(validatePageTitle("Diario → 2027", "p1", pages)).toBeNull();
  });
});
