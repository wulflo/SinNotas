/** Ámbito de un borrado de logs por años. */
export type LogDeleteScope = "all" | "previous" | "current";

/**
 * Devuelve las entradas que SOBREVIVEN al borrado. `previous` elimina los años
 * anteriores al actual; `current` elimina solo el año actual; `all` no deja
 * ninguna. Comparar fechas ISO como texto funciona porque YYYY-MM-DD está
 * ordenado lexicográficamente.
 */
export function entriesOutsideLogScope<T extends { at: string }>(
  entries: readonly T[],
  scope: LogDeleteScope,
  year: number
): T[] {
  if (scope === "all") return [];
  const prefix = String(year);
  return entries.filter((entry) =>
    scope === "previous" ? entry.at >= prefix : !entry.at.startsWith(prefix)
  );
}
