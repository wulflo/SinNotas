/**
 * Selección múltiple de «Todas las páginas». Funciones puras sobre un `Set`
 * de ids para poder probarlas sin DOM.
 */

export function togglePageSelection(
  selected: ReadonlySet<string>,
  pageId: string,
  checked: boolean
): Set<string> {
  const next = new Set(selected);
  if (checked) next.add(pageId);
  else next.delete(pageId);
  return next;
}

/** Marca o desmarca todas las notas visibles (checkbox de la cabecera). */
export function setVisiblePageSelection(
  selected: ReadonlySet<string>,
  pageIds: readonly string[],
  checked: boolean
): Set<string> {
  const next = new Set(selected);
  for (const id of pageIds) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

/** Descarta ids que ya no existen (notas borradas entre renders). */
export function prunePageSelection(
  selected: ReadonlySet<string>,
  existingIds: ReadonlySet<string>
): Set<string> {
  return new Set([...selected].filter((id) => existingIds.has(id)));
}
