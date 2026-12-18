/**
 * Editor de nota de Mobile: render de un bullet (vista previa + edición raw) y
 * de su árbol anidado, división con Enter y guardado diferido.
 *
 * Se extrajo de `review-app.ts` con un `Host` explícito para la bóveda, la
 * hoja del editor y el estado de imágenes.
 */
import { translate } from "../i18n";
import type { BlockNode, PageData } from "../types";
import {
  deleteOrMergeBlock,
  findNodeLocation,
  getFlatVisibleBlocks,
  indentBlock,
  insertBlockAfter,
  outdentBlock,
} from "../editor/tree-engine";
import { sanitizeHtml } from "../editor/markdown";
import { splitBlockProperties } from "../editor/flashcard-markers";
import { createCalloutIcon, parseCalloutProperties } from "../views/callouts";
import {
  parseMobileNoteBlock,
  renderNoteBlockHtml,
  replaceMobileNoteBlockText,
} from "./note-block-render";
import type { PageFormat } from "./page-format";
import { listNumberingLabels, type ListMarkerStyle } from "../views/list-numbering";

/** Funciones y estado de `MobileApp` de los que depende el editor de nota. */
export interface PageBlocksHost {
  getPages(): PageData[];
  setPages(pages: PageData[]): void;
  /** Guardado diferido del vault mientras se escribe. */
  scheduleSavePage(page: PageData): void;
  savePage(page: PageData): Promise<void> | void;
  /** Contenedor desplazable donde se pintan los bullets. */
  getPageBlocksContainer(): HTMLElement;
  openPageEditor(page: PageData): void;
  applyPageFormat(textarea: HTMLTextAreaElement, format: PageFormat): void;
  getImageSize(source: string): { width: number; height: number } | undefined;
  setImageSize(source: string, size: { width: number; height: number }): void;
  resolveImageUrl(source?: string): Promise<string | null>;
}

let host: PageBlocksHost | null = null;

export function configurePageBlocks(next: PageBlocksHost): void {
  host = next;
}

function getHost(): PageBlocksHost {
  if (!host) throw new Error("page-blocks: falta configurePageBlocks()");
  return host;
}

/** Renderiza un bullet (rendered + raw + live-preview) y sus hijos anidados. */
export function renderNoteBlock(block: BlockNode, page: PageData): HTMLElement {
  const h = getHost();
  const wrapper = document.createElement("div");
  wrapper.className = "block-item mobile-page-block";
  wrapper.dataset.id = block.id;
  wrapper.dataset.blockId = block.id;

  const callout = block.type === "image"
    ? null
    : parseCalloutProperties(splitBlockProperties(block.content).properties);
  if (callout) {
    wrapper.classList.add("is-callout");
    wrapper.dataset.callout = callout.id;
    wrapper.style.setProperty("--callout-color", callout.color);
  }

  const row = document.createElement("div");
  row.className = "block-row";

  // viñeta + sangria
  const handle = document.createElement("div");
  handle.className = "block-bullet-handle";
  const bullet = document.createElement("div");
  bullet.className = `block-bullet bullet-dot${block.children?.length && block.collapsed ? " has-collapsed-children" : ""}`;
  handle.appendChild(bullet);
  row.appendChild(handle);

  const rendered = document.createElement("div");
  rendered.className = "mobile-page-block-render block-editor-rendered markdown-rendered";
  const parts = parseMobileNoteBlock(block);
  const rememberImageSizes = (): void => {
    rendered.querySelectorAll<HTMLImageElement>("img[data-image-source]").forEach((image) => {
      if (image.naturalWidth && image.naturalHeight) {
        h.setImageSize(image.dataset.imageSource || "", {
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
      }
    });
  };
  const resolveImagesIn = (rootEl: HTMLElement): void => {
    rootEl.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
      const source = image.dataset.imageSource || image.getAttribute("src") || undefined;
      const knownSize = source ? h.getImageSize(source) : undefined;
      if (knownSize) {
        image.width = knownSize.width;
        image.height = knownSize.height;
      }
      image.addEventListener("load", () => {
        if (!image.naturalWidth || !image.naturalHeight) return;
        h.setImageSize(source || "", {
          width: image.naturalWidth,
          height: image.naturalHeight,
        });
        image.width = image.naturalWidth;
        image.height = image.naturalHeight;
      }, { once: true });
      image.addEventListener("error", () => image.classList.add("image-block-failed"), { once: true });
      void h.resolveImageUrl(source).then(
        (url) => {
          if (!image.isConnected) return;
          if (url) image.src = url;
          else image.classList.add("image-block-failed");
        },
        (error: unknown) => {
          console.error("No se pudo resolver la imagen de la nota:", source, error);
          if (image.isConnected) image.classList.add("image-block-failed");
        }
      );
    });
  };
  // Un único draw() para el render inicial y para el blur del raw: así una
  // imagen no vuelve a convertirse en `![…](…)` literal al salir de editar.
  const draw = (text: string): void => {
    rememberImageSizes();
    const current = parseMobileNoteBlock({
      content: text,
      type: block.type,
      imageAlt: block.imageAlt,
    });
    rendered.replaceChildren();
    if (current.image) {
      const img = document.createElement("img");
      img.className = "mobile-page-image block-image-node max-w-full h-auto";
      img.alt = current.image.alt || block.imageAlt || translate("Imagen");
      img.dataset.imageSource = current.image.source;
      img.loading = "lazy";
      img.decoding = "async";
      img.draggable = false;
      rendered.appendChild(img);
      if (current.image.text) {
        const textEl = document.createElement("div");
        textEl.className = "block-image-preview-text";
        textEl.innerHTML = sanitizeHtml(renderNoteBlockHtml(current.image.text, h.getPages()));
        rendered.appendChild(textEl);
      }
    } else {
      rendered.innerHTML = sanitizeHtml(renderNoteBlockHtml(current.visible, h.getPages()));
      if (!current.visible.trim()) rendered.dataset.placeholder = translate("Escribe algo...");
      else delete rendered.dataset.placeholder;
    }
    resolveImagesIn(rendered);
  };
  draw(parts.raw);
  rendered.title = translate("Pulsar para editar este bloque");

  // LIVE PREVIEW por bullet: rendered por defecto; activo raw; los demás renderizados; blur→render.
  rendered.hidden = false;

  const textarea = document.createElement("textarea");
  textarea.className = "mobile-page-block-input block-editor-raw";
  textarea.rows = Math.max(2, parts.visible.split("\n").length);
  textarea.value = parts.visible;
  textarea.hidden = true;
  textarea.spellcheck = false;
  textarea.placeholder = translate("Escribe algo...");

  const reRender = (): void => draw(textarea.value);
  rendered.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("[data-query-page-title]")) return;
    rendered.hidden = true;
    textarea.hidden = false;
    autoGrow();
    textarea.focus({ preventScroll: true });
    // En Android, enfocar un textarea recién mostrado puede seleccionarlo
    // entero y el resaltado nativo se ve como un recuadro gris sobre el
    // bloque: se colapsa la selección al extremo más cercano del caret.
    if (textarea.selectionStart !== textarea.selectionEnd) {
      const caret = textarea.selectionEnd ?? 0;
      textarea.setSelectionRange(caret, caret);
    }
  });
  rendered.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLElement>("[data-query-page-title]");
    if (!link) return;
    event.preventDefault();
    event.stopPropagation();
    const targetPage = h.getPages().find((candidate) => candidate.title === link.dataset.queryPageTitle);
    if (targetPage) h.openPageEditor(targetPage);
  });
  // `<textarea>` trunca scrolleando; auto-grow (scrollHeight) para NO truncar en raw.
  const autoGrow = (): void => {
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  };
  textarea.style.overflowY = "hidden";
  textarea.addEventListener("input", () => {
    replaceMobileNoteBlockText(block, textarea.value);
    h.scheduleSavePage(page);
    autoGrow();
  });
  autoGrow();
  // Atajos de formato, indentación y Enter conservan el modelo del outliner Desktop.
  textarea.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
      const format = ({
        b: "bold",
        i: "italic",
        u: "underline",
        s: "strike",
      } as const)[event.key.toLowerCase() as "b" | "i" | "u" | "s"];
      if (format) {
        event.preventDefault();
        h.applyPageFormat(textarea, format);
        return;
      }
    }

    // Backspace al inicio y Suprimir al final borran/fusionan el bullet, no
    // solo lo vacían.
    if ((event.key === "Backspace" || event.key === "Delete") && !event.isComposing) {
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? start;
      const atStart = start === 0 && end === 0;
      const atEnd = start === textarea.value.length && end === textarea.value.length;
      if ((event.key === "Backspace" && atStart) || (event.key === "Delete" && atEnd)) {
        replaceMobileNoteBlockText(block, textarea.value);
        event.preventDefault();
        void mergeBlockWithNeighbor(page, block, event.key === "Backspace" ? "previous" : "next");
        return;
      }
    }

    if (event.key === "Tab") {
      event.preventDefault();
      const caretStart = textarea.selectionStart ?? textarea.value.length;
      const caretEnd = textarea.selectionEnd ?? caretStart;
      replaceMobileNoteBlockText(block, textarea.value);
      const nextTree = event.shiftKey
        ? outdentBlock(page.blocks, block.id)
        : indentBlock(page.blocks, block.id);
      if (!nextTree) return;
      page.blocks = nextTree;
      h.scheduleSavePage(page);
      const container = h.getPageBlocksContainer();
      const scrollTop = container.scrollTop;
      h.openPageEditor(page);
      container.scrollTop = scrollTop;
      const target = Array.from(container.querySelectorAll<HTMLElement>("[data-block-id]"))
        .find((element) => element.dataset.blockId === block.id);
      target?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
      const nextTextarea = target?.querySelector<HTMLTextAreaElement>("textarea:not([hidden])");
      nextTextarea?.setSelectionRange(caretStart, caretEnd);
      return;
    }

    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? start;
      const empty = textarea.value.trim() === "" && start === 0 && end === 0;
      if (empty) {
        // En Mobile no hay tecla Shift: el segundo Enter (sobre el bullet vacío
        // que creó el primero) lo desindenta en vez de crear otro hermano.
        const outdented = outdentBlock(page.blocks, block.id);
        if (outdented) {
          page.blocks = outdented;
          getHost().scheduleSavePage(page);
          const container = getHost().getPageBlocksContainer();
          const scrollTop = container.scrollTop;
          getHost().openPageEditor(page);
          container.scrollTop = scrollTop;
          const target = Array.from(container.querySelectorAll<HTMLElement>("[data-block-id]"))
            .find((element) => element.dataset.blockId === block.id);
          target?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
          return;
        }
      }
      void addBlockAfterBlock(
        page,
        block.id,
        textarea.value.slice(0, start),
        textarea.value.slice(end)
      );
    }
  });
  textarea.addEventListener("blur", () => { reRender(); rendered.hidden = false; textarea.hidden = true; });

  row.append(rendered, textarea);
  if (callout) {
    const header = document.createElement("div");
    header.className = "callout-header";
    const icon = document.createElement("span");
    icon.className = "callout-header-icon";
    icon.appendChild(createCalloutIcon(callout.icon, 16));
    const title = document.createElement("span");
    title.className = "callout-header-title";
    title.textContent = callout.title;
    header.append(icon, title);
    wrapper.appendChild(header);
  }
  wrapper.appendChild(row);

  // hijos: <ul> anidado con sangria
  if (block.children?.length && !block.collapsed) {
    const childList = document.createElement("ul");
    childList.className = "block-children";
    renderNoteBlockTree(childList, block.children, page, 1);
    wrapper.appendChild(childList);
  }
  return wrapper;
}

/**
 * Fusiona el bullet con su vecino al borrar en el borde, como el outliner de
 * Desktop: Backspace al inicio tira del anterior (o lo elimina si está vacío)
 * y Suprimir al final absorbe el siguiente.
 */
async function mergeBlockWithNeighbor(
  page: PageData,
  block: BlockNode,
  direction: "previous" | "next"
): Promise<boolean> {
  const h = getHost();
  const container = h.getPageBlocksContainer();
  const scrollTop = container.scrollTop;
  let focusId = block.id;
  let caret = 0;

  if (direction === "previous") {
    const result = deleteOrMergeBlock(page.blocks, block.id);
    if (!result) return false;
    page.blocks = result.newTree;
    focusId = result.targetFocusId ?? block.id;
    caret = result.cursorOffset;
  } else {
    const flat = getFlatVisibleBlocks(page.blocks);
    const index = flat.findIndex((item) => item.id === block.id);
    const next = flat[index + 1];
    if (!next) return false;
    const location = findNodeLocation(page.blocks, block.id);
    const nextLocation = findNodeLocation(page.blocks, next.id);
    if (!location || !nextLocation) return false;
    const current = location.parentList[location.index];
    const nextBlock = nextLocation.parentList[nextLocation.index];
    // Con hijos o contenido no trivial, se deja el comportamiento nativo.
    if (nextBlock.children?.length) return false;
    if (current.content.trim() === "") {
      nextLocation.parentList.splice(nextLocation.index, 1);
      focusId = next.id;
      caret = 0;
    } else {
      current.content += nextBlock.content;
      nextLocation.parentList.splice(nextLocation.index, 1);
      caret = current.content.length;
    }
  }

  try {
    await h.savePage(page);
    h.setPages(h.getPages());
  } catch (error) {
    console.error("No se pudo fusionar el bullet:", error);
    return false;
  }
  h.openPageEditor(page);
  container.scrollTop = scrollTop;
  const item = Array.from(container.querySelectorAll<HTMLElement>("[data-block-id]"))
    .find((element) => element.dataset.blockId === focusId);
  item?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
  item?.querySelector<HTMLTextAreaElement>("textarea:not([hidden])")?.setSelectionRange(caret, caret);
  return true;
}

/** Enter divide en el caret, inserta el resto en el siguiente bullet y persiste. */export async function addBlockAfterBlock(
  page: PageData,
  blockId: string,
  currentValue: string,
  nextValue: string
): Promise<void> {
  const h = getHost();
  const loc = findNodeLocation(page.blocks, blockId);
  if (loc) replaceMobileNoteBlockText(loc.parentList[loc.index], currentValue);
  const result = insertBlockAfter(page.blocks, blockId, nextValue);
  if (!result) return;
  page.blocks = result.newTree;
  try {
    await h.savePage(page);
    h.setPages(h.getPages());
  } catch (error) { console.error("No se pudo añadir el bullet:", error); }
  const focusId = result.newBlockId;
  const container = h.getPageBlocksContainer();
  const scrollTop = container.scrollTop;
  h.openPageEditor(page);
  container.scrollTop = scrollTop;
  const freshBlock = Array.from(container.querySelectorAll<HTMLElement>("[data-block-id]"))
    .find((element) => element.dataset.blockId === focusId);
  freshBlock?.querySelector<HTMLElement>(".block-editor-rendered")?.click();
  freshBlock?.querySelector<HTMLTextAreaElement>("textarea:not([hidden])")?.setSelectionRange(0, 0);
}

/** Renderiza bullets anidados `<ul class="block-children">` (un solo `<ul>` por nivel). */
export function renderNoteBlockTree(
  container: HTMLElement,
  blocks: BlockNode[],
  page: PageData,
  depth: number
): void {
  // `renderNoteBlock` ya crea el `<ul>` de los hijos: reutilizar el contenedor
  // evita la doble anidación que desplazaba la sangría en Mobile.
  const list = container.tagName === "UL" ? container : document.createElement("ul");
  list.classList.add("blocks-tree");
  // La guía de sangría (`border-left` de `.block-children`) solo pertenece a
  // listas anidadas: en la raíz dibujaba una línea sin ningún bullet.
  if (depth > 0) list.classList.add("block-children");
  for (const block of blocks) list.appendChild(renderNoteBlock(block, page));
  if (list.children.length === 0) return;
  if (list !== container) container.appendChild(list);
}

/**
 * Aplica el modo de marcadores al árbol ya renderizado, igual que el outliner
 * de Desktop: en lista numerada cada bullet recibe su ruta jerárquica
 * («1.2.a.») como `data-ordinal` y el CSS la pinta en lugar del punto.
 */
export function applyNoteListNumbering(
  container: HTMLElement,
  blocks: readonly BlockNode[],
  style: ListMarkerStyle
): void {
  const ordered = style === "ordered";
  container
    .querySelector(".blocks-tree")
    ?.classList.toggle("is-ordered-list", ordered);
  container
    .querySelectorAll<HTMLElement>(".bullet-dot")
    .forEach((dot) => dot.removeAttribute("data-ordinal"));
  if (!ordered) return;
  const labels = listNumberingLabels(blocks);
  container.querySelectorAll<HTMLElement>(".block-item[data-id]").forEach((item) => {
    const label = labels.get(item.dataset.id || "");
    if (label) item.querySelector<HTMLElement>(".bullet-dot")?.setAttribute("data-ordinal", label);
  });
}
