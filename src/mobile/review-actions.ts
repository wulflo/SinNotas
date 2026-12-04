/**
 * Acciones que deben responder aunque haya una escritura IPC/SAF en curso.
 * `menu`/`close-sidebar` son navegación y `reveal` es puramente visual: ninguna
 * cambia el estado de repaso ni hace I/O, así que no debe descartarse el tap.
 */
const ACTIONS_ALLOWED_WHILE_BUSY = new Set(["menu", "close-sidebar", "reveal"]);

export function isReviewActionBlockedByBusy(
  action: string | undefined,
  busy: boolean
): boolean {
  return busy && !ACTIONS_ALLOWED_WHILE_BUSY.has(action ?? "");
}
