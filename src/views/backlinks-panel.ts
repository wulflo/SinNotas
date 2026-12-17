/**
 * Panel de retroenlaces y enlaces salientes de la nota abierta: contadores,
 * listas paginadas y snippets con wikilinks navegables.
 *
 * Se extrajo de `desktop.ts` con un `Host` explícito para la nota actual, la
 * bóveda, la apertura de notas, la traducción y los comandos de retroenlaces.
 */
import type { Backlink, PageData } from "../types";
import type { BacklinkPage } from "../tauri/commands";
import { getAllBlocksFlat } from "../editor/tree-engine";
import { collectOutgoingLinks, type WikiLinkRef } from "../store/wikilinks";
import { renderBacklinkSnippetHtml, wireBacklinkWikilinks } from "./backlink-render";
import { createOutgoingLinkIcon, createPageIcon } from "./page-icon";

/** Funciones de `desktop.ts` de las que depende el panel. */
export interface BacklinksPanelHost {
  /** Nota abierta ahora mismo; se consulta en vivo para validar el token. */
  getCurrentPage(): PageData;
  /** Todas las notas de la bóveda (escaneo en modo web). */
  getPages(): PageData[];
  getPageByTitle(title: string): PageData | undefined;
  /** Abre una nota por título. */
  loadPage(title: string): Promise<void> | void;
  translate(text: string): string;
  /** true en Tauri: los retroenlaces vienen del backend Rust. */
  isTauri(): boolean;
  /** Ventana paginada de retroenlaces del backend. */
  findBacklinksPage(pageTitle: string, offset: number, limit: number): Promise<BacklinkPage>;
  /** Tamaño de fuente escalado por la preferencia de tipografía. */
  scaledFontSize(px: number): string;
  showToast(message: string): void;
}

let host: BacklinksPanelHost | null = null;

export function configureBacklinksPanel(next: BacklinksPanelHost): void {
  host = next;
}

function getHost(): BacklinksPanelHost {
  if (!host) throw new Error("backlinks-panel: falta configureBacklinksPanel()");
  return host;
}

const backlinksContainer = document.getElementById("backlinks-list") as HTMLDivElement;
const refCountBadge = document.getElementById("ref-count") as HTMLSpanElement;
const outgoingLinksContainer = document.getElementById(
  "outgoing-links-list"
) as HTMLDivElement | null;
const outgoingCountBadge = document.getElementById("outgoing-count") as HTMLSpanElement | null;

let backlinksRenderToken = 0;

/**
 * Los retroenlaces recorren todos los bloques del vault. Se pintan en el
 * siguiente turno para que abrir una nota no espere a ese recorrido; el token
 * descarta resultados de una nota que ya no está abierta.
 */
export function scheduleRenderBacklinks(): void {
  const panel = getHost();
  const token = ++backlinksRenderToken;
  const pageId = panel.getCurrentPage().id;
  window.setTimeout(() => {
    if (token !== backlinksRenderToken || panel.getCurrentPage().id !== pageId) return;
    renderBacklinks();
  }, 0);
}

export function renderBacklinks(): void {
  const panel = getHost();
  // Los retroenlaces del Tauri salen de la caché de Rust (`find_backlinks`),
  // que ya trae los refs por nota extraídos en el parseo; el scan regex del
  // 100% de la bóveda solo queda para el modo web (sin backend).
  const token = backlinksRenderToken;
  const pageId = panel.getCurrentPage().id;
  const outgoing = collectOutgoingLinks(panel.getCurrentPage());
  if (outgoingCountBadge) outgoingCountBadge.innerText = outgoing.length.toString();
  if (outgoingLinksContainer) outgoingLinksContainer.innerHTML = "";
  paintOutgoingLinks(outgoing, panel);

  const BACKLINK_PAGE_SIZE = 50;
  let loaded: Backlink[] = [];
  let total = 0;
  let visible = BACKLINK_PAGE_SIZE;
  let webBacklinks: Backlink[] = [];

  const makeCard = (ref: Backlink): HTMLElement => {
    const card = document.createElement("div");
    card.className = "backlink-card";
    const source = document.createElement("div");
    source.className = "backlink-source";
    source.append(
      createPageIcon(Boolean(panel.getPageByTitle(ref.source_page)?.isJournal)),
      ` ${ref.source_page} `
    );
    const lineInfo = document.createElement("span");
    lineInfo.style.color = "var(--ls-text-muted)";
    lineInfo.style.fontSize = panel.scaledFontSize(11);
    lineInfo.textContent = `(${panel.translate("línea")} ${ref.line_number})`;
    source.append(lineInfo);
    source.addEventListener("click", () => panel.loadPage(ref.source_page));

    const snippet = document.createElement("div");
    snippet.className = "backlink-snippet";
    // Mismo render que el editor: LaTeX, markdown inline y wikilinks sin
    // corchetes (con alias si lo tienen), pero con destino navegable.
    snippet.innerHTML = renderBacklinkSnippetHtml(ref.snippet);
    wireBacklinkWikilinks(snippet, (title) => panel.loadPage(title));
    card.append(source, snippet);
    return card;
  };

  const paint = (): void => {
    backlinksContainer.replaceChildren();
    if (loaded.length === 0) {
      backlinksContainer.innerHTML =
        '<div class="empty-backlinks">No hay retroenlaces vinculados a esta página.</div>';
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const ref of loaded.slice(0, visible)) fragment.appendChild(makeCard(ref));
    backlinksContainer.appendChild(fragment);
    if (loaded.length < total) {
      const more = document.createElement("button");
      more.className = "font-option-btn";
      more.type = "button";
      more.textContent = panel.translate("Mostrar más retroenlaces");
      more.addEventListener("click", () => {
        if (token !== backlinksRenderToken || panel.getCurrentPage().id !== pageId) return;
        const nextVisible = visible + BACKLINK_PAGE_SIZE;
        if (nextVisible <= loaded.length || !panel.isTauri()) {
          visible = nextVisible;
          if (!panel.isTauri()) {
            loaded = webBacklinks.slice(0, visible);
          }
          paint();
          return;
        }
        void panel
          .findBacklinksPage(panel.getCurrentPage().title, loaded.length, BACKLINK_PAGE_SIZE)
          .then((page) => {
            if (token !== backlinksRenderToken || panel.getCurrentPage().id !== pageId) return;
            loaded = [...loaded, ...page.items];
            total = page.total;
            visible = nextVisible;
            paint();
          })
          .catch((error: unknown) => {
            console.error("No se pudieron cargar más retroenlaces:", error);
          });
      });
      backlinksContainer.appendChild(more);
    }
  };

  const applyBacklinks = (window: BacklinkPage): void => {
    if (token !== backlinksRenderToken || panel.getCurrentPage().id !== pageId) return;
    loaded = window.items;
    total = window.total;
    visible = BACKLINK_PAGE_SIZE;
    refCountBadge.innerText = window.total.toString();
    paint();
  };

  if (panel.isTauri()) {
    panel
      .findBacklinksPage(panel.getCurrentPage().title, 0, BACKLINK_PAGE_SIZE)
      .then(applyBacklinks)
      .catch((error: unknown) => {
        console.error("No se pudo consultar retroenlaces del backend:", error);
        applyBacklinks({ items: [], total: 0 });
      });
    return;
  }
  webBacklinks = legacyScanBacklinks(panel.getCurrentPage().title, panel);
  applyBacklinks({
    items: webBacklinks.slice(0, BACKLINK_PAGE_SIZE),
    total: webBacklinks.length,
  });
}

/** Escaneo retroenlaces en memoria: modo web/fallback sin backend. */
function legacyScanBacklinks(targetTitle: string, panel: BacklinksPanelHost): Backlink[] {
  const backlinks: Backlink[] = [];
  const pattern = new RegExp(
    `\\[\\[${targetTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\]`,
    "i"
  );
  panel.getPages().forEach((page) => {
    if (page.title.toLowerCase() === targetTitle.toLowerCase()) return;
    getAllBlocksFlat(page.blocks).forEach((block, index) => {
      if (pattern.test(block.content)) {
        backlinks.push({
          source_page: page.title,
          source_path: page.path,
          line_number: index + 1,
          snippet: block.content,
        });
      }
    });
  });
  return backlinks;
}

function paintOutgoingLinks(outgoing: WikiLinkRef[], panel: BacklinksPanelHost): void {
  if (!outgoingLinksContainer) return;
  if (outgoing.length === 0) {
    outgoingLinksContainer.innerHTML =
      '<div class="empty-backlinks">Esta página no enlaza a ninguna otra nota.</div>';
    return;
  }

  for (const ref of outgoing) {
    const exists = Boolean(panel.getPageByTitle(ref.targetTitle));
    const card = document.createElement("div");
    card.className = `backlink-card outgoing-link-card${exists ? "" : " is-broken"}`;

    const target = document.createElement("div");
    target.className = "backlink-source";
    target.append(createOutgoingLinkIcon(), document.createTextNode(` ${ref.targetTitle}`));
    if (!exists) {
      const broken = document.createElement("span");
      broken.className = "outgoing-broken-badge";
      broken.textContent = panel.translate("enlace roto");
      target.append(" ", broken);
    }
    const lineInfo = document.createElement("span");
    lineInfo.style.color = "var(--ls-text-muted)";
    lineInfo.style.fontSize = panel.scaledFontSize(11);
    lineInfo.textContent = ` (${panel.translate("línea")} ${ref.lineNumber})`;
    target.append(lineInfo);
    target.addEventListener("click", () => {
      if (!exists) {
        panel.showToast(`${panel.translate("Creando la nota")} "${ref.targetTitle}"…`);
      }
      panel.loadPage(ref.targetTitle);
    });

    const snippet = document.createElement("div");
    snippet.className = "backlink-snippet";
    if (ref.alias) {
      const alias = document.createElement("span");
      alias.className = "outgoing-alias-label";
      alias.textContent = `${panel.translate("Alias")}: ${ref.alias}`;
      snippet.appendChild(alias);
    }
    const rendered = document.createElement("span");
    rendered.innerHTML = renderBacklinkSnippetHtml(ref.snippet.trim());
    snippet.appendChild(rendered);
    wireBacklinkWikilinks(snippet, (title) => panel.loadPage(title));

    card.appendChild(target);
    card.appendChild(snippet);
    outgoingLinksContainer.appendChild(card);
  }
}
