import { occlusionGroupKey, parseImageOcclusions } from "../editor/image-occlusion";
import { findNodeLocation, getAllBlocksFlat } from "../editor/tree-engine";
import type { ReviewRingEvent } from "../editor/review-ring";
import type { BlockNode, Flashcard, PageData } from "../types";
import { FlashcardsManager, type CardScheduleSnapshot } from "./flashcards-manager";

/**
 * Discriminador de huella de oclusión, idéntico a `scanPages`: cuando hay más
 * de un grupo (`groups.size > 1`), la huella incluye la clave del grupo
 * (`occlusionGroupKey`); con un solo grupo, cadena vacía. `card.imageOcclusion`
 * es la primera región del grupo, igual que `group[0]` en `scanPages`.
 */
function occlusionFingerprintDiscriminator(card: Flashcard, block: BlockNode): string {
  if (card.cardType !== "image-occlusion") return "";
  const regions = parseImageOcclusions(block.content);
  const groups = new Set(regions.map((region) => occlusionGroupKey(region)));
  if (groups.size <= 1) return "";
  const key = card.imageOcclusion ? occlusionGroupKey(card.imageOcclusion) : "";
  // Si la región activa no está en el bloque (defensivo), recaer en la primera clave.
  return groups.has(key) ? key : (groups.values().next().value ?? "");
}

/** Coincide la huella con discriminador; fallback sin discriminador por compatibilidad. */
function cardFingerprintMatches(block: BlockNode, card: Flashcard): boolean {
  if (!card.fingerprint) return true;
  const type = card.cardType;
  const discriminator = occlusionFingerprintDiscriminator(card, block);
  if (FlashcardsManager.cardFingerprint(block.content, type, discriminator) === card.fingerprint) return true;
  // Compatibilidad con tarjetas persistidas sin discriminador de grupo.
  return FlashcardsManager.cardFingerprint(block.content, type) === card.fingerprint;
}

export interface ReviewCardTarget {
  page: PageData;
  block: BlockNode;
}

export interface ReviewTargetLookup {
  /** El escritorio usa `vault.getPageByTitle` (insensible a mayúsculas y con
   * alias); el móvil compara títulos de forma exacta. Se inyecta a propósito. */
  findPageByTitle: (title: string) => PageData | undefined;
  /** El móvil recupera tarjetas con el `b-N` reasignado; el escritorio no. */
  fallbackWhenBlockMissing?: boolean;
}

/**
 * Resuelve la nota y el bloque real de una tarjeta usando el `page.id`
 * incrustado en su id antes que el título, y validando la huella estable.
 * Devuelve una referencia viva al bloque: quien califica la muta en memoria.
 */
export function findReviewCardTarget(
  card: Flashcard,
  pages: PageData[],
  lookup: ReviewTargetLookup
): ReviewCardTarget | null {
  const pageIdMatch = card.id.match(/^fc-(?:image|cloze|basic)-(p-[^-]+)-/);
  const page =
    (pageIdMatch && pages.find((candidate) => candidate.id === pageIdMatch[1])) ||
    lookup.findPageByTitle(card.pageTitle);
  if (!page) return null;

  const location = findNodeLocation(page.blocks, card.blockId);
  const block = location?.parentList[location.index];
  if (block && cardFingerprintMatches(block, card)) {
    return { page, block };
  }
  if (!location && !lookup.fallbackWhenBlockMissing) return null;
  if (!card.fingerprint) return null;

  const fallback = getAllBlocksFlat(page.blocks).find((candidate) => cardFingerprintMatches(candidate, card));
  return fallback ? { page, block: fallback } : null;
}

function cardTypeFromCardId(cardId: string): "basic" | "cloze" | "image-occlusion" {
  if (cardId.includes("image")) return "image-occlusion";
  if (cardId.includes("cloze")) return "cloze";
  return "basic";
}

/** Localiza el bloque de un repaso del diario validando instantánea y huella. */
export function locateReviewBlock(
  event: ReviewRingEvent,
  pages: PageData[],
  lookup: Pick<ReviewTargetLookup, "findPageByTitle"> & {
    expected?: CardScheduleSnapshot;
  }
): ReviewCardTarget | null {
  const matchesSnapshot = (block: BlockNode): boolean =>
    !!lookup.expected &&
    FlashcardsManager.scheduleSnapshotsEqual(
      FlashcardsManager.readScheduleSnapshot(block.content),
      lookup.expected
    );
  const matchesFingerprint = (block: BlockNode): boolean =>
    !!event.cardFingerprint &&
    FlashcardsManager.cardFingerprint(block.content, cardTypeFromCardId(event.cardId)) === event.cardFingerprint;

  const preferredPage = pages.find((candidate) => candidate.id === event.pageId);
  if (preferredPage) {
    const location = findNodeLocation(preferredPage.blocks, event.blockId);
    if (location) {
      const block = location.parentList[location.index];
      if (matchesSnapshot(block) || matchesFingerprint(block)) {
        return { page: preferredPage, block };
      }
    }
  }

  // El `b-N` pudo cambiar: la huella es estable y, en diarios antiguos sin
  // huella, la instantánea esperada tiene `last-reviewed`, único por repaso.
  for (const page of pages) {
    if (page.blocksLoaded === false) continue;
    for (const block of getAllBlocksFlat(page.blocks)) {
      if (!matchesFingerprint(block) && !matchesSnapshot(block)) continue;
      if (!/card-s::|last-reviewed::|#card\b/i.test(block.content)) continue;
      return { page, block };
    }
  }
  return null;
}

/** Recalcula el id de la tarjeta cuando cambia el sufijo `b-N` del bloque. */
export function reviewCardIdForBlock(
  cardId: string,
  blockId: string,
  currentBlockId: string
): string {
  const oldSuffix = `-${blockId}`;
  // Tarjeta única del bloque: `fc-cloze-<page>-<block>`.
  if (cardId.endsWith(oldSuffix)) {
    return `${cardId.slice(0, -oldSuffix.length)}-${currentBlockId}`;
  }
  // Varias tarjetas del mismo bloque (oclusión `-1`, cloze `{{…}}` `-2`):
  // se conserva el índice final y solo se sustituye el bloque.
  const indexed = cardId.match(/^(.*)-(\d+)$/);
  if (indexed && indexed[1].endsWith(oldSuffix)) {
    return `${indexed[1].slice(0, -oldSuffix.length)}-${currentBlockId}-${indexed[2]}`;
  }
  return cardId;
}
