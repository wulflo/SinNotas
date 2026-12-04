import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import {
  filterAllPages,
  formatPageDate,
  isAllPagesSort,
  nextAllPagesSort,
  nextPropertySort,
  pageCreatedMs,
  pageUpdatedMs,
  parseAllPagesSort,
  sortAllPages,
} from "./all-pages";

function page(
  id: string,
  title: string,
  updatedAt?: string,
  overrides: Partial<PageData> = {}
): PageData {
  return {
    id,
    title,
    path: `notas/${id}.md`,
    blocks: [],
    updatedAt,
    ...overrides,
  };
}

const displayTitle = (entry: PageData): string => entry.title;
const createdAtOf = (entry: PageData): number | null => {
  const values: Record<string, number> = {
    a: 100,
    b: 300,
    c: 200,
  };
  return values[entry.id] ?? null;
};

describe("filterAllPages", () => {
  const pages = [
    page("a", "Página de Álgebra"),
    page("b", "Biología"),
    page("c", "Programación"),
  ];

  it("devuelve todas las páginas si la búsqueda está vacía", () => {
    expect(filterAllPages(pages, "   ", displayTitle)).toEqual(pages);
  });

  it("ignora mayúsculas y acentos", () => {
    expect(filterAllPages(pages, "pagina algebra", displayTitle).map((p) => p.id)).toEqual(["a"]);
    expect(filterAllPages(pages, "BIOLOGIA", displayTitle).map((p) => p.id)).toEqual(["b"]);
  });

  it("encuentra coincidencias parciales", () => {
    expect(filterAllPages(pages, "gram", displayTitle).map((p) => p.id)).toEqual(["c"]);
  });

  it("busca también en el título interno de los diarios", () => {
    const journal = page("j", "Diarios", "2026-10-17 10:00", {
      isJournal: true,
      journalDate: "2026-10-17",
      path: "journals/2026_10_17.md",
    });
    const label = (entry: PageData) => (entry.isJournal ? "Diario 17 oct 2026" : entry.title);

    expect(filterAllPages([journal], "2026_10_17", label)).toHaveLength(1);
    expect(filterAllPages([journal], "17 oct", label)).toHaveLength(1);
  });
});

describe("parseAllPagesSort", () => {
  it("valida los valores admitidos", () => {
    expect(isAllPagesSort("updated-desc")).toBe(true);
    expect(isAllPagesSort("created-desc")).toBe(false);
    expect(isAllPagesSort(null)).toBe(false);
  });

  it("usa la última modificación descendente por defecto", () => {
    expect(parseAllPagesSort("desconocido")).toEqual({ key: "updated", direction: "desc" });
    expect(parseAllPagesSort("created-asc")).toEqual({ key: "updated", direction: "desc" });
  });

  it("admite propiedades creadas con clave `property:<clave>`", () => {
    expect(isAllPagesSort("property:status-asc")).toBe(true);
    expect(isAllPagesSort("property:status-desc")).toBe(true);
    expect(isAllPagesSort("property:-asc")).toBe(false);
    expect(isAllPagesSort("property:status")).toBe(false);
    expect(parseAllPagesSort("property:status-asc")).toEqual({ key: "property:status", direction: "asc" });
    expect(parseAllPagesSort("property:status-desc")).toEqual({ key: "property:status", direction: "desc" });
  });

  it("no confunde guiones dentro de la clave con la dirección", () => {
    // clave `mi-estado` + dirección `asc`
    expect(parseAllPagesSort("property:mi-estado-asc"))
      .toEqual({ key: "property:mi-estado", direction: "asc" });
    // clave `mi-estado-asc` + dirección `asc`
    expect(parseAllPagesSort("property:mi-estado-asc-asc"))
      .toEqual({ key: "property:mi-estado-asc", direction: "asc" });
    // `isAllPagesSort("created-asc")` sigue siendo falso
    expect(isAllPagesSort("created-asc")).toBe(false);
  });
});

describe("pageUpdatedMs y pageCreatedMs", () => {
  it("prefiere las marcas en ms del backend", () => {
    const entry = page("a", "Alfa", "2026-10-17 10:00", {
      updatedAtMs: 1_700_000_000_000,
      createdAtMs: 1_600_000_000_000,
    });
    expect(pageUpdatedMs(entry)).toBe(1_700_000_000_000);
    expect(pageCreatedMs(entry, createdAtOf)).toBe(1_600_000_000_000);
  });

  it("cae al string ISO y al resolutor inyectado cuando faltan las ms", () => {
    const entry = page("a", "Alfa", "2026-10-17 10:00");
    expect(pageUpdatedMs(entry)).toBe(Date.parse("2026-10-17T10:00"));
    expect(pageCreatedMs(entry, createdAtOf)).toBe(100);
  });

  it("devuelve null sin datos", () => {
    const entry = page("z", "Zeta");
    expect(pageUpdatedMs(entry)).toBeNull();
    expect(pageCreatedMs(entry, () => null)).toBeNull();
  });

  it("ordena por updatedAtMs ignorando el string", () => {
    const entries = [
      page("a", "Alfa", "2026-01-01 00:00", { updatedAtMs: 300, createdAtMs: 30 }),
      page("b", "Beta", "2026-02-01 00:00", { updatedAtMs: 200, createdAtMs: 10 }),
      page("c", "Gamma", "2026-03-01 00:00", { updatedAtMs: 100, createdAtMs: 20 }),
    ];
    expect(sortAllPages(entries, "updated-asc", displayTitle, () => null).map((p) => p.id))
      .toEqual(["c", "b", "a"]);
  });
});

describe("nextAllPagesSort", () => {
  it("alterna la misma columna y empieza asc en una nueva", () => {
    expect(nextAllPagesSort("updated-desc", "updated")).toBe("updated-asc");
    expect(nextAllPagesSort("updated-asc", "updated")).toBe("updated-desc");
    expect(nextAllPagesSort("updated-desc", "title")).toBe("title-asc");
    expect(nextAllPagesSort("title-asc", "updated")).toBe("updated-asc");
  });
});

describe("nextPropertySort", () => {
  it("ciclo apagado → A→Z → Z→A → apagado en la propiedad padre", () => {
    const key = "property:status" as const;
    expect(nextPropertySort("updated-desc", key)).toBe("property:status-asc");
    expect(nextPropertySort("property:status-asc", key)).toBe("property:status-desc");
    expect(nextPropertySort("property:status-desc", key)).toBeNull();
  });

  it("una propiedad distinta empieza alfabética A→Z", () => {
    expect(nextPropertySort("property:otra-asc", "property:status")).toBe("property:status-asc");
  });
});

describe("formatPageDate", () => {
  it("devuelve una raya para fechas desconocidas", () => {
    expect(formatPageDate(null)).toBe("—");
    expect(formatPageDate(undefined)).toBe("—");
    expect(formatPageDate(Number.NaN)).toBe("—");
  });

  it("formatea una marca válida con el idioma indicado", () => {
    const formatted = formatPageDate(Date.UTC(2026, 9, 17, 10, 0), "es");
    expect(formatted).toContain("2026");
    expect(formatted).not.toBe("—");
  });
});

describe("sortAllPages", () => {
  const pages = [
    page("a", "Alfa", "2026-10-17 10:00"),
    page("b", "beta", "2026-10-18 10:00"),
    page("c", "Gamma", "2026-10-16 10:00"),
  ];

  it("ordena por última modificación en ambos sentidos", () => {
    expect(sortAllPages(pages, "updated-desc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["b", "a", "c"]);
    expect(sortAllPages(pages, "updated-asc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["c", "a", "b"]);
  });

  it("ordena por nombre con collation numérica y sin distinguir mayúsculas", () => {
    expect(sortAllPages(pages, "title-asc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["a", "b", "c"]);
    expect(sortAllPages(pages, "title-desc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["c", "b", "a"]);
  });

  it("deja las fechas de modificación desconocidas al final en ambos sentidos", () => {
    const withUnknown = [...pages, page("z", "Zeta")];
    expect(sortAllPages(withUnknown, "updated-desc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["b", "a", "c", "z"]);
    expect(sortAllPages(withUnknown, "updated-asc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["c", "a", "b", "z"]);
  });

  it("mantiene las páginas fijadas arriba dentro de la clave elegida", () => {
    const pinnedLast = pages.map((entry) =>
      entry.id === "c" ? { ...entry, pinned: true } : entry
    );
    expect(sortAllPages(pinnedLast, "updated-desc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["c", "b", "a"]);
    expect(sortAllPages(pinnedLast, "title-asc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["c", "a", "b"]);
  });

  it("no muta el arreglo original", () => {
    const original = [...pages];
    sortAllPages(pages, "title-desc", displayTitle, createdAtOf);
    expect(pages).toEqual(original);
  });

  it("ordena alfabéticamente por propiedad creada; lo vacío va al final", () => {
    const withProps = [
      page("a", "Alfa", undefined, { frontmatter: ["status: Pendiente"] }),
      page("b", "Beta", undefined, { frontmatter: ["status: aprobado"] }),
      page("c", "Gamma", undefined, { frontmatter: ["status: Borrador"] }),
      page("d", "Delta", undefined, { frontmatter: ["otra: 1"] }),
      page("e", "Epsilon", undefined, { frontmatter: ["status:"] }),
    ];
    // alfabético sin distinguir mayúsculas/acentos; `b`(aprobado) < `c`(Borrador) < `a`(Pendiente)
    expect(sortAllPages(withProps, "property:status-asc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["b", "c", "a", "d", "e"]);
    expect(sortAllPages(withProps, "property:status-desc", displayTitle, createdAtOf).map((p) => p.id))
      .toEqual(["a", "c", "b", "d", "e"]);
  });
});
