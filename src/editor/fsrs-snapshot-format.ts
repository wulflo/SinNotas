/**
 * Snapshot FSRS compacto para el ring de deshacer/rehacer.
 *
 * No es un formato de archivo: es un campo de texto dentro de
 * `review-ring.txt`. Reutiliza los mismos nombres de propiedad que Markdown
 * (`card-s`, `due-date`, …) para que el snapshot se pueda aplicar con
 * `FlashcardsManager.applyScheduleSnapshot()` sin conversiones.
 *
 * Sin compatibilidad con el antiguo prefijo `R2`: el ring nuevo usa `R3` y
 * solo llama a estas funciones.
 */

import type { CardState } from "./fsrs";
import type { CardScheduleSnapshot } from "../views/flashcards-manager";
import { escapeField, splitEscapedFields, unescapeField } from "./escaped-fields";

const NUMBER_FIELDS: ReadonlyArray<[keyof CardScheduleSnapshot, string]> = [
  ["stability", "card-s"],
  ["difficulty", "card-d"],
  ["stabilityFast", "card-s-fast"],
  ["reps", "card-reps"],
  ["lapses", "card-lapses"],
  ["intervalDays", "interval-days"],
  ["easeFactor", "ease-factor"],
  ["learningStep", "card-learn-step"],
];

const STRING_FIELDS: ReadonlyArray<[keyof CardScheduleSnapshot, string]> = [
  ["lastReviewDate", "last-reviewed"],
  ["dueDate", "due-date"],
];

function numberValue(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return value;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && TIMESTAMP_PATTERN.test(value) ? value : undefined;
}

/** Fecha o instante ISO: solo dígitos, separadores de fecha/hora y zona. */
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+Z-]+)?$/;

/** Serializa solo los campos presentes, en orden estable. */
export function serializeCompactSnapshot(snapshot: CardScheduleSnapshot): string {
  const parts: string[] = [];
  for (const [field, key] of NUMBER_FIELDS) {
    const value = numberValue(snapshot[field]);
    if (value !== undefined) parts.push(`${key}=${escapeField(String(value))}`);
  }
  for (const [field, key] of STRING_FIELDS) {
    const value = stringValue(snapshot[field]);
    if (value !== undefined) parts.push(`${key}=${escapeField(value)}`);
  }
  const state = numberValue(snapshot.state);
  if (state !== undefined && Number.isInteger(state) && state >= 0 && state <= 3) {
    parts.push(`card-state=${state}`);
  }
  return parts.join(";");
}

/**
 * Parsea un snapshot compacto. `""` representa una tarjeta sin programación
 * (antes de su primer repaso). Devuelve `undefined` si un campo conocido tiene
 * un valor inválido; el ring no debe reescribir un archivo ambiguo.
 */
export function parseCompactSnapshot(raw: string): CardScheduleSnapshot | undefined {
  const snapshot: CardScheduleSnapshot = {};
  if (!raw) return snapshot;
  for (const part of splitEscapedFields(raw, ";")) {
    if (!part) continue;
    const equals = part.indexOf("=");
    if (equals <= 0) return undefined;
    const key = part.slice(0, equals);
    const value = unescapeField(part.slice(equals + 1));
    const numberField = NUMBER_FIELDS.find(([, candidate]) => candidate === key);
    if (numberField) {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) return undefined;
      (snapshot as Record<string, unknown>)[numberField[0]] = parsed;
      continue;
    }
    const stringField = STRING_FIELDS.find(([, candidate]) => candidate === key);
    if (stringField) {
      if (!value || !TIMESTAMP_PATTERN.test(value)) return undefined;
      (snapshot as Record<string, unknown>)[stringField[0]] = value;
      continue;
    }
    if (key === "card-state") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 0 || parsed > 3) return undefined;
      snapshot.state = parsed as CardState;
      continue;
    }
    // Campo desconocido: se ignora para permitir añadir metadatos en el futuro.
  }
  return snapshot;
}
