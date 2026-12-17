/**
 * Esquema web/Mobile del índice derivado de flashcards. Mismo contrato que
 * `src-tauri/src/repetition_index.rs`, pero persistido en localStorage porque
 * la build de navegador no tiene el binario `.sinnotas/repetition/cards-index.bin`.
 *
 * Markdown sigue siendo la fuente de verdad: este índice se recalcula desde
 * las páginas al guardarlas y se descarta si la versión del esquema cambia.
 */

import { countBraceClozeDeletions, splitBlockProperties } from "../editor/flashcard-markers";
import { occlusionGroupKey, parseImageOcclusions } from "../editor/image-occlusion";
import { getAllBlocksFlat } from "../editor/tree-engine";
import type { BlockNode, FlashcardType, PageData } from "../types";
import {
  CARD_INDEX_STORAGE_KEY,
  FLAG_BURIED,
  FLAG_SUSPENDED,
  cardId,
  contentFingerprint,
  emptyCardIdWindow,
  emptyCardIndex,
  parseCardIndex,
  serializeCardIndex,
  type CardIdWindow,
  type CardIndexEntry,
  type CardIndexFile,
  type RepetitionQuery,
} from "../views/flashcard-index-contract";

const CLOZE_RE = /==[^=\n]{1,500}==/s;
const STATUS_RE = /^\s*(TODO|LATER|DOING|NOW|DONE)\s+/i;

function propertyMap(properties: readonly string[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const line of properties) {
    const match = line.match(/^([\w-]+)::\s*(.*)$/i);
    if (match) map.set(match[1].toLowerCase(), match[2].trim());
  }
  return map;
}

function cardTypeOf(content: string, visible: string): FlashcardType | null {
  if (/image-occlusions::/i.test(content)) return "image-occlusion";
  if (CLOZE_RE.test(visible)) return "cloze";
  // Una llave suelta también genera tarjeta cloze (una por eliminación).
  if (countBraceClozeDeletions(visible) > 0) return "cloze";
  if (/#card\b/i.test(visible)) return "basic";
  return null;
}

function dateKeyToMillis(value: string | undefined): number {
  if (!value) return 0;
  const trimmed = value.trim();
  if (!trimmed) return 0;
  // Fecha sola `YYYY-MM-DD` → medianoche UTC; ISO `due-date` (`toISOString`) conserva minutos/ms.
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const time = Date.parse(`${trimmed}T00:00:00.000Z`);
    return Number.isFinite(time) ? time : 0;
  }
  const time = Date.parse(trimmed);
  return Number.isFinite(time) ? time : 0;
}

function numberProperty(map: Map<string, string>, name: string): number {
  const value = Number(map.get(name));
  return Number.isFinite(value) ? value : 0;
}

/** Extrae las entradas de una nota sin renderizar Markdown. */
export function entriesFromPage(page: PageData): CardIndexEntry[] {
  const entries: CardIndexEntry[] = [];
  const flagProperty = (map: Map<string, string>, name: string, bit: number): number =>
    /^(true|yes|1)$/i.test((map.get(name) || "").trim()) ? bit : 0;
  const visit = (block: BlockNode): void => {
    const { text, properties } = splitBlockProperties(block.content);
    const cardType = cardTypeOf(block.content, text);
    if (!cardType) return;
    const map = propertyMap(properties);
    entries.push({
      page_path: page.path,
      page_title: page.title,
      block_id: block.id,
      card_type: cardType,
      fingerprint: contentFingerprint(block.content),
      due: dateKeyToMillis(map.get("due-date")),
      stability: numberProperty(map, "card-s"),
      stability_fast: numberProperty(map, "card-s-fast"),
      difficulty: numberProperty(map, "card-d"),
      reps: numberProperty(map, "card-reps"),
      lapses: numberProperty(map, "card-lapses"),
      last_review: dateKeyToMillis(map.get("last-reviewed")),
      state: Math.max(0, Math.min(3, Math.round(numberProperty(map, "card-state")))),
      step: (() => {
        const value = Number(map.get("card-learn-step"));
        return Number.isFinite(value) ? value : -1;
      })(),
      flags:
        flagProperty(map, "suspended", FLAG_SUSPENDED) |
        flagProperty(map, "buried", FLAG_BURIED),
      card_count:
        cardType === "image-occlusion"
          ? Math.max(
              1,
              new Set(parseImageOcclusions(block.content).map(occlusionGroupKey)).size
            )
          : cardType === "cloze" && !CLOZE_RE.test(text)
            ? Math.max(1, countBraceClozeDeletions(text))
            : 1,
      search_text: text
        .replace(STATUS_RE, "")
        .replace(/#card/gi, "")
        .replace(/[{}]/g, "")
        .replace(/==/g, "")
        .trim()
        .toLowerCase(),
    });
  };
  getAllBlocksFlat(page.blocks).forEach(visit);
  return entries;
}

export class FlashcardIndexStore {
  private index: CardIndexFile = emptyCardIndex();

  public load(): CardIndexFile {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(CARD_INDEX_STORAGE_KEY);
    } catch {
      // WebView sin localStorage: el índice solo vive en memoria.
    }
    this.index = parseCardIndex(raw);
    return this.index;
  }

  public getIndex(): CardIndexFile {
    return this.index;
  }

  /** Huella del vault desde metadatos (ruta + mtime), sin leer Markdown. */
  public refreshVaultFingerprint(pages: readonly PageData[]): void {
    // Hash del contenido, no de `updatedAtMs`: guardar sin cambiar texto no
    // debe provocar una nueva escritura del índice.
    const signature = pages
      .map((page) => `${page.path}\u0000${contentFingerprint(JSON.stringify(page.blocks))}`)
      .sort()
      .join("\u0001");
    this.index = { ...this.index, vault_fingerprint: contentFingerprint(signature) };
    this.save();
  }

  /** Sustituye solo las entradas de la nota guardada. */
  public refreshPage(page: PageData): void {
    const prefix = `ci-${page.path}::`;
    const oldPageEntries: Record<string, CardIndexEntry> = {};
    const entries: Record<string, CardIndexEntry> = {};
    for (const [id, entry] of Object.entries(this.index.entries)) {
      if (id.startsWith(prefix)) oldPageEntries[id] = entry;
      else entries[id] = entry;
    }
    const nextPageEntries: Record<string, CardIndexEntry> = {};
    for (const entry of entriesFromPage(page)) {
      nextPageEntries[cardId(page.path, entry.block_id)] = entry;
    }
    const unchanged = JSON.stringify(oldPageEntries) === JSON.stringify(nextPageEntries);
    Object.assign(entries, nextPageEntries);
    if (unchanged) return;
    this.index = { ...this.index, entries };
    this.save();
  }

  public removePage(path: string): void {
    const prefix = `ci-${path}::`;
    const entries: Record<string, CardIndexEntry> = {};
    for (const [id, entry] of Object.entries(this.index.entries)) {
      if (!id.startsWith(prefix)) entries[id] = entry;
    }
    this.index = { ...this.index, entries };
    this.save();
  }

  /** Misma consulta paginada que el comando Rust, sobre el esquema web. */
  public query(query: RepetitionQuery, allowedTitles?: ReadonlySet<string>): CardIdWindow {
    const selected: Array<[string, number]> = [];
    for (const [id, entry] of Object.entries(this.index.entries)) {
      if (query.deck_id && allowedTitles && !allowedTitles.has(entry.page_title)) continue;
      if (query.due_before !== null && (entry.due <= 0 || entry.due > query.due_before)) continue;
      selected.push([id, entry.due]);
    }
    selected.sort(([idA, dueA], [idB, dueB]) =>
      query.order === "due"
        ? (dueA === 0 ? 1 : 0) - (dueB === 0 ? 1 : 0) || dueA - dueB || idA.localeCompare(idB)
        : idA.localeCompare(idB)
    );
    if (selected.length === 0) return emptyCardIdWindow();
    return {
      ids: selected.slice(query.offset, query.offset + query.limit).map(([id]) => id),
      total: selected.length,
      offset: query.offset,
    };
  }

  private save(): void {
    try {
      localStorage.setItem(CARD_INDEX_STORAGE_KEY, serializeCardIndex(this.index));
    } catch {
      // Si no se puede persistir, seguimos con el índice en memoria.
    }
  }
}
