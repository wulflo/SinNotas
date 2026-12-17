import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FlashcardsManager } from "./flashcards-manager";
import { MATURE_INTERVAL_DAYS, flashcardStateBucket } from "./flashcard-filters";
import type { BlockNode, Flashcard, PageData } from "../types";

/**
 * Graduación con fechas simuladas: el programador debe mover la tarjeta por
 * New → Learning → Review y, al fallar en Review, a Relearning y de vuelta.
 * Se prueba con todos los tipos de tarjeta (básica, cloze por bloque `==…==`,
 * cloze por eliminación `{{…}}` y oclusión), persistiendo en Markdown entre
 * cada repaso como hace la app.
 */

const START = new Date(2026, 2, 1, 9, 0, 0); // 1 mar 2026, 09:00 local

function makePage(id: string, title: string, blocks: BlockNode[]): PageData {
  return { id, title, path: `notes/${title}.md`, blocks };
}

const occlusionRegions = JSON.stringify([
  { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
]);

const cardTypes = [
  {
    name: "básica",
    expectedType: "basic",
    content: "Pregunta :: Respuesta #card",
  },
  {
    name: "cloze por bloque",
    expectedType: "cloze",
    content: "La capital de Francia es ==París==",
  },
  {
    name: "cloze por eliminación",
    expectedType: "cloze",
    content: "La capital de Francia es {{París}} y la de Italia es {{Roma}}",
  },
  {
    name: "oclusión",
    expectedType: "image-occlusion",
    content: `![[assets/x.png]]\nimage-occlusions:: ${occlusionRegions}`,
  },
] as const;

interface ReviewOutcome {
  at: Date;
  state: number | undefined;
  learningStep: number | undefined;
  lapses: number;
  intervalDays: number;
  dueDate: string | undefined;
  bucket: string;
}

function simulate(
  initialContent: string,
  ratings: Array<1 | 2 | 3 | 4>
): { outcomes: ReviewOutcome[]; content: string; cardType: string } {
  vi.setSystemTime(START);
  let content = initialContent;
  const outcomes: ReviewOutcome[] = [];
  let cardType = "";

  for (const rating of ratings) {
    // Cada repaso ocurre un segundo después del vencimiento del anterior.
    const previousDue = outcomes[outcomes.length - 1]?.dueDate;
    if (previousDue) {
      vi.setSystemTime(new Date(Date.parse(previousDue) + 1000));
    }
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("p1", "Nota", [{ id: "b1", type: "text", content, children: [] }])], "new-first");
    const card = manager.getCurrentCard();
    if (!card) throw new Error(`sin tarjeta en el paso ${outcomes.length + 1}`);
    cardType = card.cardType;
    const result = manager.rate(rating);
    if (!result) throw new Error(`rate() devolvió null en el paso ${outcomes.length + 1}`);
    content = FlashcardsManager.updateBlockFSRS(
      content,
      result.fsrs,
      result.intervalDays,
      result.easeFactor
    );
    outcomes.push({
      at: new Date(),
      state: result.fsrs.state,
      learningStep: result.fsrs.learningStep,
      lapses: result.fsrs.lapses,
      intervalDays: result.intervalDays,
      dueDate: result.card.dueDate,
      bucket: flashcardStateBucket(result.card),
    });
  }
  return { outcomes, content, cardType };
}

describe("graduación del programador con fechas simuladas", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(cardTypes)("$name: New → Learning → Review → lapse → Review", ({ content, expectedType }) => {
    const { outcomes, content: finalContent, cardType } = simulate(content, [
      3, // New: Good pasa al último paso (10m)
      3, // Learning último paso → gradúa a Review
      3, // Review: el intervalo crece
      1, // Review fallado → Relearning + lapso
      3, // Relearning → vuelve a Review
    ]);

    expect(cardType).toBe(expectedType);

    // 1) Entra en Learning en el último paso (Good desde New).
    expect(outcomes[0]).toMatchObject({ state: 1, learningStep: 1, lapses: 0 });
    expect(outcomes[0].intervalDays).toBeCloseTo(10 / 1440, 5);
    // 2) Gradúa: Review y al menos un día.
    expect(outcomes[1].state).toBe(2);
    expect(outcomes[1].learningStep).toBeUndefined();
    expect(outcomes[1].intervalDays).toBeGreaterThanOrEqual(1);
    // 3) Sigue en Review con un intervalo mayor.
    expect(outcomes[2].state).toBe(2);
    expect(outcomes[2].intervalDays).toBeGreaterThan(outcomes[1].intervalDays);
    // 4) Fallo: Relearning y lapso contado (solo se cuenta desde Review).
    expect(outcomes[3].state).toBe(3);
    expect(outcomes[3].lapses).toBe(1);
    expect(outcomes[3].intervalDays).toBeCloseTo(10 / 1440, 5);
    // 5) Vuelve a Review con el mínimo de un día.
    expect(outcomes[4].state).toBe(2);
    expect(outcomes[4].intervalDays).toBeGreaterThanOrEqual(1);

    // Los vencimientos siempre están en el futuro respecto del repaso.
    for (const outcome of outcomes) {
      expect(Date.parse(outcome.dueDate || "")).toBeGreaterThanOrEqual(outcome.at.getTime());
    }

    // El estado persistido en Markdown coincide con el final de la cadena.
    const last = outcomes[outcomes.length - 1];
    const snapshot = FlashcardsManager.readScheduleSnapshot(finalContent);
    expect(snapshot.state).toBe(2);
    expect(snapshot.lapses).toBe(1);
    expect(snapshot.learningStep).toBeUndefined();
    expect(snapshot.intervalDays).toBe(last.intervalDays);
    expect(snapshot.dueDate).toBe(last.dueDate);
    // La oclusión conserva sus regiones al reescribir la programación.
    if (expectedType === "image-occlusion") {
      expect(finalContent).toContain("image-occlusions::");
      expect(finalContent).toContain("assets/x.png");
    }
  });

  it.each(cardTypes)("$name: Easy desde New gradúa de inmediato", ({ content }) => {
    const { outcomes } = simulate(content, [4]);
    expect(outcomes[0].state).toBe(2);
    expect(outcomes[0].learningStep).toBeUndefined();
    expect(outcomes[0].intervalDays).toBeGreaterThanOrEqual(1);
  });

  it("un repaso en Learning no cuenta lapso aunque sea Again", () => {
    const { outcomes } = simulate(cardTypes[0].content, [3, 1]);
    expect(outcomes[1].state).toBe(1);
    expect(outcomes[1].lapses).toBe(0);
  });

  it.each(cardTypes)("$name: nueva → aprendizaje → joven → madura", ({ content }) => {
    const { outcomes } = simulate(content, [3, 3, 3, 3, 3, 3]);
    const buckets = outcomes.map((outcome) => outcome.bucket);
    expect(buckets[0]).toBe("learning");
    expect(buckets[1]).toBe("young");
    expect(buckets).toContain("mature");
    // Una vez madura, más aciertos no la devuelven a joven.
    const firstMature = buckets.indexOf("mature");
    expect(buckets.slice(firstMature).every((bucket) => bucket === "mature")).toBe(true);
  });

  it.each(cardTypes)("$name: secuencia exacta de estados hasta madura", ({ content }) => {
    const { outcomes } = simulate(content, [3, 3, 3, 3, 3, 3]);
    const states = outcomes.map((outcome) => outcome.state);
    // New → Learning (1) y desde ahí siempre Review (2).
    expect(states[0]).toBe(1);
    expect(states.slice(1).every((state) => state === 2)).toBe(true);

    const intervals = outcomes.map((outcome) => outcome.intervalDays);
    for (let index = 1; index < intervals.length; index += 1) {
      expect(intervals[index]).toBeGreaterThanOrEqual(intervals[index - 1]);
    }

    const buckets = outcomes.map((outcome) => outcome.bucket);
    const firstMature = buckets.indexOf("mature");
    expect(firstMature).toBeGreaterThanOrEqual(2);
    expect(intervals[firstMature]).toBeGreaterThanOrEqual(MATURE_INTERVAL_DAYS);
  });

  it("el umbral de madura es 21 días de intervalo", () => {
    const card = (interval: number, overrides: Partial<Flashcard> = {}): Flashcard =>
      ({
        suspended: false,
        fsrs: { state: 2 },
        lastIntervalDays: interval,
        ...overrides,
      }) as unknown as Flashcard;
    expect(flashcardStateBucket(card(1))).toBe("young");
    expect(flashcardStateBucket(card(MATURE_INTERVAL_DAYS - 0.1))).toBe("young");
    expect(flashcardStateBucket(card(MATURE_INTERVAL_DAYS))).toBe("mature");
    expect(flashcardStateBucket(card(MATURE_INTERVAL_DAYS, { suspended: true }))).toBe("suspended");
    expect(
      flashcardStateBucket({ suspended: false, fsrs: { state: 0 }, lastIntervalDays: 0 } as unknown as Flashcard)
    ).toBe("new");
    expect(
      flashcardStateBucket({ suspended: false, fsrs: { state: 3 }, lastIntervalDays: 40 } as unknown as Flashcard)
    ).toBe("learning");
  });
});
