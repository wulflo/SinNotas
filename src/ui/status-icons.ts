/**
 * Iconos de estado tokenizados (`currentColor`) para sustituir emoji usados
 * como iconos en la interfaz. Sin CSS propio: tamaño y trazo van en el SVG.
 */
const svg = (body: string): string =>
  `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const STATUS_ICONS = {
  calendar: svg('<rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 10h18"></path>'),
  timer: svg('<circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2.5 2M9 2h6"></path>'),
  check: svg('<path d="m5 12 5 5 9-10"></path>'),
  celebrate: svg('<path d="M4 20 9 5l10 10z"></path><path d="M14 4v2M20 10h-2M17 6l1.5-1.5"></path>'),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path>'),
  book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>'),
  video: svg('<rect x="2" y="5" width="14" height="14" rx="2"></rect><path d="m16 10 6-3v10l-6-3"></path>'),
  article: svg('<path d="M5 3h14v18H5z"></path><path d="M8 8h8M8 12h8M8 16h5"></path>'),
  globe: svg('<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"></path>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><path d="m21 15-5-5L5 21"></path>'),
  chevronUp: svg('<path d="m6 15 6-6 6 6"></path>'),
  chevronDown: svg('<path d="m6 9 6 6 6-6"></path>'),
  chevronRight: svg('<path d="m9 5 7 7-7 7"></path>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"></path>'),
  indentIn: svg('<path d="M4 5v8a3 3 0 0 0 3 3h9"></path><path d="m13 13 3 3-3 3"></path>'),
  indentOut: svg('<path d="M4 5v8a3 3 0 0 0 3 3h9"></path><path d="m16 13-3 3 3 3"></path>'),
  star: svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9z"></path>'),
  plus: svg('<path d="M12 5v14M5 12h14"></path>'),
  file: svg('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path>'),
} as const;

export type StatusIconKind = keyof typeof STATUS_ICONS;

/** Envoltorio inline para insertar el icono junto a texto. */
export function statusIcon(kind: StatusIconKind): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "status-icon";
  span.setAttribute("aria-hidden", "true");
  span.style.display = "inline-flex";
  span.style.alignItems = "center";
  span.innerHTML = STATUS_ICONS[kind];
  return span;
}
