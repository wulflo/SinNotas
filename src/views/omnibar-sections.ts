/**
 * Secciones del desplegable del omnibar (títulos, etiquetas, contenido):
 * cabeceras con contador, orden canónico e iconos tokenizados.
 */
/** Iconos del omnibar, con el mismo trazo que el resto de la interfaz. */
export const OMNIBAR_ICONS = {
  note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6M8 13h8M8 17h8"></path></svg>',
  journal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M16 2v4M8 2v4M3 9h18"></path><path d="M8 13h3M8 17h6"></path></svg>',
  content: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"></path></svg>',
  create: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>',
} as const;

export type OmnibarSectionKind = "titles" | "tags" | "content";
const OMNIBAR_SECTIONS: OmnibarSectionKind[] = ["titles", "tags", "content"];

/**
 * Devuelve (creándola si hace falta) la sección del desplegable y mantiene el
 * orden canónico títulos → etiquetas → contenido, aunque las últimas lleguen
 * después por el debounce. La cabecera es pegajosa al hacer scroll.
 */
export function ensureOmnibarSection(
  dropdown: HTMLElement,
  kind: OmnibarSectionKind,
  label: string,
  count: number
): HTMLElement {
  let section = dropdown.querySelector<HTMLElement>(
    `[data-omnibar-section="${kind}"]`
  );
  if (!section) {
    section = document.createElement("section");
    section.className = "search-dropdown-section";
    section.dataset.omnibarSection = kind;
    const nextKind = OMNIBAR_SECTIONS.slice(OMNIBAR_SECTIONS.indexOf(kind) + 1).find(
      (candidate) =>
        dropdown.querySelector(`[data-omnibar-section="${candidate}"]`) !== null
    );
    const next = nextKind
      ? dropdown.querySelector(`[data-omnibar-section="${nextKind}"]`)
      : null;
    if (next) dropdown.insertBefore(section, next);
    else dropdown.appendChild(section);
    const header = document.createElement("div");
    header.className = "search-dropdown-section-title";
    section.appendChild(header);
  }
  const header = section.querySelector<HTMLElement>(".search-dropdown-section-title")!;
  header.replaceChildren();
  const name = document.createElement("span");
  name.textContent = label;
  const badge = document.createElement("span");
  badge.className = "search-dropdown-section-count";
  badge.textContent = String(count);
  header.append(name, badge);
  return section;
}

/** Icono de fila con el mismo tamaño que el árbol de páginas. */
export function omnibarIcon(name: keyof typeof OMNIBAR_ICONS): HTMLElement {
  const icon = document.createElement("span");
  icon.className = "search-dropdown-item-icon";
  icon.innerHTML = OMNIBAR_ICONS[name];
  return icon;
}

