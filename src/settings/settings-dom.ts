/**
 * Acceso a los elementos del overlay de Ajustes.
 *
 * El overlay se desmonta del DOM al arrancar y se re-monta al abrirlo, así que
 * `document.getElementById` deja de encontrarlo. El menú capturado al inicio
 * sigue siendo el mismo nodo en memoria: se consulta dentro de él.
 */
let root: HTMLElement | null = null;

export function setSettingsRoot(element: HTMLElement): void {
  root = element;
}

export function settingsElement<T extends HTMLElement = HTMLElement>(id: string): T | null {
  return (root ?? document).querySelector<T>(`#${id}`);
}
