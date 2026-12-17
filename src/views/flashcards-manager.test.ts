import { describe, expect, it, vi } from "vitest";
import {
  applyDailyLimits,
  dailyLimitUsage,
  FlashcardsManager,
} from "./flashcards-manager";
import { BlockNode, Flashcard, PageData } from "../types";
import { FSRS7_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-7";

function makePage(id: string, title: string, cardContent: string): PageData {
  const block: BlockNode = { id: `${id}-b1`, type: "text", content: cardContent, children: [] };
  return { id, title, path: `notes/${title}.md`, blocks: [block] };
}

/** Medianoche local del día `addDays` después de una revisión ISO. */
function localMidnightAfter(reviewedIso: string, addDays: number): string {
  const due = new Date(reviewedIso);
  due.setDate(due.getDate() + addDays);
  due.setHours(0, 0, 0, 0);
  return due.toISOString();
}

/**
 * Programación repasada ayer que vence dentro de `intervalDays` días.
 * Es relativa a hoy para que la tarjeta no se vuelva "vencida" con el paso
 * del tiempo (una fecha fija acaba cayendo en el pasado y rompe el test).
 */
function futureSchedule(intervalDays = 30): { lastReviewed: string; dueDate: string } {
  const reviewed = new Date();
  reviewed.setDate(reviewed.getDate() - 1);
  reviewed.setHours(12, 0, 0, 0);
  const lastReviewed = reviewed.toISOString();
  return { lastReviewed, dueDate: localMidnightAfter(lastReviewed, intervalDays) };
}

const pages: PageData[] = [
  makePage("p1", "Nota A", "Pregunta A #card"),
  makePage("p2", "Nota B", "Pregunta B #card"),
];

describe("apertura con bóveda grande", () => {
  it("10.000 tarjetas se escanean sin llamar a Date.parse", () => {
    const pages = Array.from({ length: 10_000 }, (_value, index) =>
      makePage(
        `p-${index}`,
        `Nota ${index}`,
        `Pregunta #card\ncard-s:: 5\ncard-d:: 5\ncard-reps:: 1\nlast-reviewed:: 2026-11-29T10:00:00.000Z\ndue-date:: 2026-12-01`
      )
    );
    const spy = vi.spyOn(Date, "parse");
    try {
      const manager = new FlashcardsManager();
      manager.scanVault(pages, "new-first");
      expect(manager.getAllCards()).toHaveLength(10_000);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("fechas numéricas", () => {
  it("guarda dueMs y lastReviewedMs al escanear y los mantiene al valorar", () => {
    const schedule = futureSchedule(30);
    const manager = new FlashcardsManager();
    const cards = manager.scanPages([
      makePage(
        "p-numeric",
        "Numerica",
        `Pregunta #card\ncard-s:: 5\ncard-d:: 5\ncard-reps:: 1\nlast-reviewed:: ${schedule.lastReviewed}\ndue-date:: ${schedule.dueDate}`
      ),
    ]);
    const card = cards[0];
    expect(card.dueMs).toBe(Date.parse(schedule.dueDate));
    expect(card.lastReviewedMs).toBe(Date.parse(schedule.lastReviewed));
    expect(Number.isFinite(card.dueMs)).toBe(true);
  });
});

describe("render bajo demanda", () => {
  it("el scan guarda Markdown y materializa el HTML solo al leer/mostrar", () => {
    const manager = new FlashcardsManager();
    const cards = manager.scanPages([makePage("p-lazy", "Lazy", "Pregunta :: ==Respuesta==")]);
    const card = cards[0];
    expect(card.renderSource).toBeDefined();
    expect(card.renderSource?.cloze).toBe(true);
    expect(card.renderSource?.question).toContain("Pregunta");

    // Leer la respuesta dispara el render una sola vez.
    expect(card.answer).toContain("Respuesta");
    manager.materializeCard(card);
    expect(card.renderSource).toBeUndefined();
    expect(card.answer).toContain("Respuesta");
  });
});

describe("detección de cloze", () => {
  it("detecta {{texto}} sin prefijo de tipo", () => {
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("p-cloze", "Cloze", "==Respuesta==")], "new-first");

    expect(manager.getAllCards()).toHaveLength(1);
    expect(manager.getAllCards()[0].cardType).toBe("cloze");
  });

  it("no hace backtracking catastrófico con llaves sin cerrar", () => {
    const manager = new FlashcardsManager();
    const malicious = makePage("p-redos", "ReDoS", "{{ ".repeat(10_000));
    const start = performance.now();

    manager.scanVault([malicious], "new-first");

    expect(performance.now() - start).toBeLessThan(500);
    expect(manager.getAllCards()).toHaveLength(0);
  });
});

describe("propiedades FSRS ancladas a su línea", () => {
  const occlusionContent = (hint: string): string => {
    const regions = [
      {
        source: "assets/x.png",
        x: 0.1,
        y: 0.2,
        width: 0.3,
        height: 0.4,
        shape: "rect",
        hint,
      },
    ];
    return `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}`;
  };

  const reviewed = {
    stability: 0.4,
    difficulty: 5,
    reps: 0,
    lapses: 0,
    state: 0 as const,
  };

  it("no lee card-s desde el hint de una oclusión", () => {
    const content = occlusionContent("card-s:: 99 y last-reviewed:: 2020-01-01");

    const snapshot = FlashcardsManager.readScheduleSnapshot(content);

    expect(snapshot.stability).toBeUndefined();
    expect(snapshot.lastReviewDate).toBeUndefined();
  });

  it("no rompe el JSON de oclusiones al calificar", () => {
    const content = occlusionContent("card-s:: 99");
    const updated = FlashcardsManager.updateBlockFSRS(content, reviewed, 1, 2.5);
    const line = updated.split("\n").find((entry) => entry.startsWith("image-occlusions::"));

    expect(line).toBeDefined();
    expect(() => JSON.parse(line!.slice("image-occlusions:: ".length))).not.toThrow();
  });

  it("no mezcla saltos de línea al escribir sobre contenido CRLF", () => {
    const updated = FlashcardsManager.updateBlockFSRS("Pregunta #card\r\n  hijo", reviewed, 1, 2.5);

    expect(updated).not.toContain("\r");
  });
});

describe("lectura de propiedades FSRS", () => {
  it("acepta notación científica como readScheduleSnapshot", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(
      [
        makePage(
          "p-sci",
          "Científica",
          "Pregunta #card\ncard-s:: 1.2e-7\ncard-d:: 1.3e-7\ninterval-days:: 1e-7"
        ),
      ],
      "new-first"
    );

    const card = manager.getAllCards()[0];
    expect(card.fsrs.stability).toBeCloseTo(1.2e-7, 12);
    expect(card.fsrs.difficulty).toBeCloseTo(1.3e-7, 12);
    expect(card.lastIntervalDays).toBeCloseTo(1e-7, 12);
  });
});

describe("programación compartida de oclusiones", () => {
  it("sincroniza todas las regiones de un mismo bloque al calificar", () => {
    const regions = [
      { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      { source: "assets/x.png", x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
    ];
    const page = makePage(
      "p-occ",
      "Oclusiones",
      `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}`
    );
    const manager = new FlashcardsManager();
    manager.scanVault([page], "new-first");
    expect(manager.getAllCards()).toHaveLength(2);

    expect(manager.rate(3)).not.toBeNull();
    const [first, second] = manager.getAllCards();

    expect(first.fsrs.reps).toBe(1);
    expect(second.fsrs.reps).toBe(1);
    expect(second.dueDate).toBe(first.dueDate);
  });
});

describe("FlashcardsManager - refresco incremental tras deshacer", () => {
  const pages: PageData[] = [
    makePage("p1", "Nota A", "Pregunta A #card"),
    makePage("p2", "Nota B", "Pregunta B #card"),
  ];

  it("actualiza solo la tarjeta indicada y conserva la tarjeta activa", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(pages, "new-first");
    const [first, second] = manager.getAllCards();

    // Simula un repaso: la tarjeta activa pasa a ser la segunda.
    manager.rate(3);
    expect(manager.getCurrentCard()?.id).toBe(second.id);

    const schedule = futureSchedule();
    const content = `Pregunta A #card
last-reviewed:: ${schedule.lastReviewed}
interval-days:: 30
due-date:: ${schedule.dueDate}`;

    const refreshed = manager.refreshCardSchedule(
      first.id,
      content,
      "new-first",
      second.id,
      false
    );

    expect(refreshed?.fsrs.lastReviewDate).toBe(schedule.lastReviewed);
    expect(refreshed?.dueDate).toBe(schedule.dueDate);
    // La tarjeta actual no se pierde aunque la deshecha salga de la cola.
    expect(manager.getCurrentCard()?.id).toBe(second.id);
    // La primera ya no está vencida y no vuelve a la cola de repaso.
    expect(manager.getCardsCount()).toBe(1);
  });
});

describe("FlashcardsManager - identidad estable y cola de sesión", () => {
  it("la huella no cambia al reasignar el b-N ni al actualizar propiedades FSRS", () => {
    const before = "Pregunta #card\ncard-s:: 2.4\nlast-reviewed:: 2026-11-01T00:00:00.000Z";
    const after = "Pregunta #card\ncard-s:: 9.1\nlast-reviewed:: 2026-11-24T00:00:00.000Z";
    const other = "Otra pregunta :: Otra respuesta #card\ncard-s:: 2.4";

    expect(FlashcardsManager.cardFingerprint(before, "basic")).toBe(
      FlashcardsManager.cardFingerprint(after, "basic")
    );
    expect(FlashcardsManager.cardFingerprint(before, "basic")).not.toBe(
      FlashcardsManager.cardFingerprint(other, "basic")
    );
    expect(FlashcardsManager.cardFingerprint(before, "basic")).not.toBe(
      FlashcardsManager.cardFingerprint(before, "cloze")
    );
  });

  it("deshacer no reconstruye la cola: el contador de la sesión queda fijo", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(pages, "new-first");
    expect(manager.getCardsCount()).toBe(2);

    const first = manager.getAllCards()[0];
    const totalBefore = manager.getCardsCount();
    const orderBefore = manager.getCards().map((card) => card.id);

    // Programación "futura" que sacaría la tarjeta de la cola de vencidas.
    const content = `${first.question ? "Pregunta A #card" : ""}
last-reviewed:: ${new Date().toISOString()}
interval-days:: 30
due-date:: 2099-01-01T00:00:00.000Z`;
    const updated = manager.updateCardInSession(first.id, content, first.id, false);

    expect(updated).not.toBeNull();
    expect(manager.getCardsCount()).toBe(totalBefore);
    expect(manager.getCards().map((card) => card.id)).toEqual(orderBefore);
    expect(manager.getCurrentCard()?.id).toBe(first.id);
  });
});

describe("FlashcardsManager - reprogramación FSRS", () => {
  it("recalcula intervalo y vencimiento de tarjetas en Review", () => {
    const content = `Pregunta #card
card-s:: 30
card-d:: 5
card-state:: 2
last-reviewed:: 2026-10-01T00:00:00.000Z
interval-days:: 30
due-date:: 2026-10-31T00:00:00.000Z`;

    const updated = FlashcardsManager.rescheduleFSRS(content, {
      w: [...FSRS7_DEFAULT_WEIGHTS],
      requestRetention: 0.8,
      maximumInterval: 36500,
      learningSteps: [1 / 1440, 10 / 1440],
      relearningSteps: [10 / 1440],
    });

    expect(updated).toContain("interval-days:: 338");
    expect(updated).toContain(`due-date:: ${localMidnightAfter("2026-10-01T00:00:00.000Z", 338)}`);
  });

  it("no modifica tarjetas Learning o Relearning", () => {
    const content = "Pregunta #card\ncard-s:: 5\ncard-state:: 1\nlast-reviewed:: 2026-10-01T00:00:00.000Z";
    expect(FlashcardsManager.rescheduleFSRS(content, {
      w: [], requestRetention: 0.9, maximumInterval: 36500, learningSteps: [], relearningSteps: [],
    })).toBeNull();
  });

  it("no reprograma una tarjeta legacy de aprendizaje sin card-state", () => {
    const content = [
      "Pregunta #card",
      "card-s:: 5",
      "card-learn-step:: 1",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
    ].join("\n");

    expect(
      FlashcardsManager.rescheduleFSRS(content, {
        w: [...FSRS7_DEFAULT_WEIGHTS],
        requestRetention: 0.9,
        maximumInterval: 36500,
        learningSteps: [1 / 1440, 10 / 1440],
        relearningSteps: [10 / 1440],
      })
    ).toBeNull();
  });

  it("usa stabilityFast al reprogramar una tarjeta en Review", () => {
    const content = (stabilityFast: number) => [
      "Pregunta #card",
      "card-s:: 10",
      `card-s-fast:: ${stabilityFast}`,
      "card-d:: 5",
      "card-state:: 2",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 10",
      "due-date:: 2026-10-11T00:00:00.000Z",
    ].join("\n");
    const parameters = {
      w: [...FSRS7_DEFAULT_WEIGHTS],
      requestRetention: 0.9,
      maximumInterval: 36500,
      learningSteps: [1 / 1440, 10 / 1440],
      relearningSteps: [10 / 1440],
    };

    const slow = FlashcardsManager.rescheduleFSRS(content(8), parameters);
    const fast = FlashcardsManager.rescheduleFSRS(content(100), parameters);

    expect(slow).toContain("interval-days:: 13");
    expect(fast).toContain("interval-days:: 15");
  });

  it("añade el rastro rápido 0.8 × estabilidad si la tarjeta no lo tiene", () => {
    const content = [
      "Pregunta #card",
      "card-s:: 30",
      "card-d:: 5",
      "card-state:: 2",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 30",
      "due-date:: 2026-10-31T00:00:00.000Z",
    ].join("\n");
    const parameters = {
      w: [...FSRS7_DEFAULT_WEIGHTS],
      requestRetention: 0.9,
      maximumInterval: 36500,
      learningSteps: [1 / 1440, 10 / 1440],
      relearningSteps: [10 / 1440],
    };

    const updated = FlashcardsManager.rescheduleFSRS(content, parameters);
    expect(updated).toContain("card-s-fast:: 24");
    expect(updated!.match(/card-s-fast::/g)).toHaveLength(1);
  });

  it("reprograma desde hoy cuando el ancla es today", () => {
    const content = [
      "Pregunta #card",
      "card-s:: 30",
      "card-d:: 5",
      "card-state:: 2",
      "last-reviewed:: 2020-01-01T00:00:00.000Z",
      "interval-days:: 30",
      "due-date:: 2020-01-31T00:00:00.000Z",
    ].join("\n");
    const parameters = {
      w: [...FSRS7_DEFAULT_WEIGHTS],
      requestRetention: 0.9,
      maximumInterval: 36500,
      learningSteps: [1 / 1440, 10 / 1440],
      relearningSteps: [10 / 1440],
    };
    const now = new Date(2026, 10, 21, 14, 10, 0, 0);

    const updated = FlashcardsManager.rescheduleFSRS(content, parameters, {
      anchor: "today",
      now,
    });
    const expected = new Date(now);
    expected.setDate(expected.getDate() + Number(updated!.match(/interval-days:: (\d+)/)![1]));
    expected.setHours(0, 0, 0, 0);
    expect(updated).toContain(`due-date:: ${expected.toISOString()}`);
  });

  it("mantiene el ancla last-reviewed por defecto y puede dar vencimiento pasado", () => {
    const content = [
      "Pregunta #card",
      "card-s:: 30",
      "card-d:: 5",
      "card-state:: 2",
      "last-reviewed:: 2020-01-01T00:00:00.000Z",
      "interval-days:: 30",
      "due-date:: 2020-01-31T00:00:00.000Z",
    ].join("\n");
    const parameters = {
      w: [...FSRS7_DEFAULT_WEIGHTS],
      requestRetention: 0.9,
      maximumInterval: 36500,
      learningSteps: [1 / 1440, 10 / 1440],
      relearningSteps: [10 / 1440],
    };

    const updated = FlashcardsManager.rescheduleFSRS(content, parameters);
    const due = new Date(updated!.match(/due-date:: (\S+)/)![1]);
    expect(due.getTime()).toBeLessThan(Date.now());
    expect(updated).toContain(
      `due-date:: ${localMidnightAfter("2020-01-01T00:00:00.000Z", 55)}`
    );
  });
});

describe("FlashcardsManager - conversión FSRS-4.5 → FSRS-7", () => {
  const parameters = {
    w: [...FSRS7_DEFAULT_WEIGHTS],
    requestRetention: 0.9,
    maximumInterval: 36500,
    learningSteps: [1 / 1440, 10 / 1440],
    relearningSteps: [10 / 1440],
  };

  it("convierte una tarjeta en Review y añade el rastro rápido", () => {
    const legacy = [
      "Pregunta #card",
      "card-s:: 10",
      "card-d:: 5",
      "card-reps:: 6",
      "card-lapses:: 0",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 10",
      "ease-factor:: 2.5",
      "due-date:: 2026-10-11T00:00:00.000Z",
      "card-state:: 2",
    ].join("\n");

    const migrated = FlashcardsManager.migrateLegacyFSRS(legacy, parameters);
    expect(migrated).not.toBeNull();

    const snapshot = FlashcardsManager.readScheduleSnapshot(migrated!);
    expect(snapshot.stability).toBe(10);
    expect(snapshot.stabilityFast).toBeCloseTo(8, 10);
    expect(snapshot.state).toBe(2);
    expect(snapshot.intervalDays).toBe(13);
    expect(snapshot.dueDate).toBe(localMidnightAfter("2026-10-01T00:00:00.000Z", 13));

    // La conversión es idempotente.
    expect(FlashcardsManager.migrateLegacyFSRS(migrated!, parameters)).toBeNull();
  });

  it("convierte una tarjeta legacy en Learning conservando su paso", () => {
    const legacy = [
      "Pregunta #card",
      "card-s:: 3.71",
      "card-d:: 5.16",
      "card-reps:: 1",
      "card-lapses:: 0",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 0.006944444444444444",
      "ease-factor:: 2.5",
      "due-date:: 2026-10-01T00:10:00.000Z",
      "card-learn-step:: 1",
    ].join("\n");

    const migrated = FlashcardsManager.migrateLegacyFSRS(legacy, parameters);
    expect(migrated).not.toBeNull();

    const snapshot = FlashcardsManager.readScheduleSnapshot(migrated!);
    expect(snapshot.stabilityFast).toBeCloseTo(2.968, 10);
    expect(snapshot.state).toBe(1);
    expect(snapshot.learningStep).toBe(1);
    expect(snapshot.intervalDays).toBeCloseTo(10 / 1440, 12);
    expect(snapshot.dueDate).toBe("2026-10-01T00:10:00.000Z");
  });

  it("convierte una tarjeta legacy en Relearning conservando su paso", () => {
    const legacy = [
      "Pregunta #card",
      "card-s:: 2.4",
      "card-d:: 7.1",
      "card-reps:: 8",
      "card-lapses:: 2",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 0.006944444444444444",
      "card-state:: 3",
      "card-learn-step:: 0",
    ].join("\n");

    const migrated = FlashcardsManager.migrateLegacyFSRS(legacy, parameters);
    expect(migrated).not.toBeNull();

    const snapshot = FlashcardsManager.readScheduleSnapshot(migrated!);
    expect(snapshot.stabilityFast).toBeCloseTo(1.92, 10);
    expect(snapshot.state).toBe(3);
    expect(snapshot.learningStep).toBe(0);
    expect(snapshot.intervalDays).toBeCloseTo(0.006944444444444444, 12);
  });

  it("infiere Relearning al convertir una tarjeta sin card-state pero con lapsos", () => {
    const legacy = [
      "Pregunta #card",
      "card-s:: 2.4",
      "card-d:: 7.1",
      "card-reps:: 8",
      "card-lapses:: 2",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 0.006944444444444444",
      "card-learn-step:: 0",
    ].join("\n");

    const migrated = FlashcardsManager.migrateLegacyFSRS(legacy, parameters);
    expect(migrated).not.toBeNull();
    expect(FlashcardsManager.readScheduleSnapshot(migrated!).state).toBe(3);
  });

  it("convierte una tarjeta con card-state sin rastro rápido y es idempotente", () => {
    const legacy = [
      "Pregunta #card",
      "card-s:: 10",
      "card-d:: 5",
      "card-reps:: 6",
      "card-lapses:: 0",
      "last-reviewed:: 2026-10-01T00:00:00.000Z",
      "interval-days:: 10",
      "card-state:: 2",
    ].join("\n");

    const migrated = FlashcardsManager.migrateLegacyFSRS(legacy, parameters);
    expect(migrated).toContain("card-s-fast:: 8");
    expect(FlashcardsManager.migrateLegacyFSRS(migrated!, parameters)).toBeNull();
  });

  it("no toca tarjetas nuevas ni tarjetas sin datos FSRS", () => {
    expect(
      FlashcardsManager.migrateLegacyFSRS("Pregunta #card", parameters)
    ).toBeNull();
    expect(
      FlashcardsManager.migrateLegacyFSRS(
        "Pregunta #card\ncard-s:: 0\nlast-reviewed:: 2026-10-01T00:00:00.000Z",
        parameters
      )
    ).toBeNull();
  });
});

describe("FlashcardsManager - siguiente tarjeta e ida a la deshecha", () => {
  const pages: PageData[] = [
    makePage("p1", "Nota A", "Pregunta A #card"),
    makePage("p2", "Nota B", "Pregunta B #card"),
    makePage("p3", "Nota C", "Pregunta C :: Respuesta C"),
  ];

  it("getNextCardId devuelve la siguiente de la cola", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(pages, "new-first");
    const ids = manager.scanVault(pages, "new-first").map((card) => card.id);

    expect(manager.getNextCardId(ids[0])).toBe(ids[1]);
  });

  it("getNextCardId devuelve null en la última y para un id inexistente", () => {
    const manager = new FlashcardsManager();
    const queue = manager.scanVault(pages, "new-first");
    const last = queue[queue.length - 1];

    expect(manager.getNextCardId(last.id)).toBeNull();
    expect(manager.getNextCardId("id-que-no-existe")).toBeNull();
  });

  it("refreshCardSchedule con activeCardId = la deshecha la deja como actual sin revelar", () => {
    const manager = new FlashcardsManager();
    const queue = manager.scanVault(pages, "new-first");
    const [first, second] = queue;

    // Puntúa A; la sesión avanza a B.
    manager.rate(3);
    expect(manager.getCurrentCard()?.id).toBe(second.id);
    manager.reveal();

    // Deshacer: el contenido vuelve al estado previo al repaso, así que A vuelve
    // a estar vencida; el refresco recibe la tarjeta deshecha como activa.
    const undoneContent = "Pregunta A #card";
    manager.refreshCardSchedule(first.id, undoneContent, "new-first", first.id, false);

    expect(manager.getCurrentCard()?.id).toBe(first.id);
    expect(manager.isRevealed()).toBe(false);
  });
});

describe("FlashcardsManager - filtro de notas", () => {
  it("escanea todas las notas y las lista aunque haya filtro activo", () => {
    const manager = new FlashcardsManager();
    manager.setPageFilter(["Nota A"]);
    const cards = manager.scanVault(pages, "new-first");

    // La sesión de repaso solo incluye la nota filtrada...
    expect(cards).toHaveLength(1);
    expect(cards[0].pageTitle).toBe("Nota A");
    expect(manager.getCards()).toHaveLength(1);

    // ...pero el selector sigue mostrando todas las notas con tarjetas.
    expect(manager.getPagesWithCards()).toEqual(["Nota A", "Nota B"]);
    expect(manager.getCardCountForPage("Nota B")).toBe(1);
    expect(manager.getAllCardsCount()).toBe(2);
  });

  it("cambiar el filtro y rescanear actualiza la sesión sin perder páginas", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(pages, "new-first");
    expect(manager.getCardsCount()).toBe(2);

    manager.setPageFilter(["Nota B"]);
    const cards = manager.scanVault(pages, "new-first");
    expect(cards).toHaveLength(1);
    expect(cards[0].pageTitle).toBe("Nota B");
    expect(manager.getPagesWithCards()).toEqual(["Nota A", "Nota B"]);

    manager.setPageFilter(null);
    expect(manager.scanVault(pages, "new-first")).toHaveLength(2);
  });

  it("una selección vacía significa 'ninguna nota', no 'todas'", () => {
    const manager = new FlashcardsManager();
    manager.setPageFilter([]);
    const cards = manager.scanVault(pages, "new-first");
    expect(cards).toHaveLength(0);
    expect(manager.getAllCardsCount()).toBe(2);
  });

  it("getPageFilter refleja el filtro activo", () => {
    const manager = new FlashcardsManager();
    manager.setPageFilter(["Nota B"]);
    manager.scanVault(pages, "new-first");
    expect(manager.getPageFilter()).toEqual(["Nota B"]);

    manager.setPageFilter(null);
    manager.scanVault(pages, "new-first");
    expect(manager.getPageFilter()).toBeNull();
  });
});

describe("FlashcardsManager.sumAllCardStats", () => {
  it("suma total, pendientes y nuevas de todas las páginas", () => {
    const stats = new Map([
      ["A", { total: 4, due: 2, new: 1 }],
      ["B", { total: 6, due: 3, new: 2 }],
    ]);
    expect(FlashcardsManager.sumAllCardStats(stats)).toEqual({ total: 10, due: 5, new: 3 });
    expect(FlashcardsManager.sumAllCardStats(new Map())).toEqual({ total: 0, due: 0, new: 0 });
  });
});

describe("FlashcardsManager - edición de tarjetas", () => {
  it("edita pregunta y respuesta conservando propiedades FSRS y la etiqueta #card", () => {
    const content = [
      "TODO Pregunta original #card",
      "card-s:: 2.5",
      "card-d:: 4.1",
      "card-reps:: 7",
      "last-reviewed:: 2026-10-20T10:00:00.000Z",
      "due-date:: 2026-10-30T10:00:00.000Z",
      "created-at:: 2026-01-01T00:00:00.000Z",
    ].join("\n");

    const updated = FlashcardsManager.applyCardEdit(content, "basic", {
      question: "  Pregunta nueva  ",
      text: "",
    });

    expect(updated.split("\n")[0]).toBe("TODO Pregunta nueva #card");
    expect(updated).toContain("card-s:: 2.5");
    expect(updated).toContain("card-d:: 4.1");
    expect(updated).toContain("card-reps:: 7");
    expect(updated).toContain("last-reviewed:: 2026-10-20T10:00:00.000Z");
    expect(updated).toContain("due-date:: 2026-10-30T10:00:00.000Z");
    expect(updated).toContain("created-at:: 2026-01-01T00:00:00.000Z");
    expect(updated).toContain("#card");
  });

  it("conserva oclusiones y propiedades desconocidas al editar una tarjeta básica", () => {
    const content = [
      "Pregunta #card",
      "image-occlusions:: [{\"source\":\"img.png\",\"x\":0.1,\"y\":0.2,\"width\":0.3,\"height\":0.4}]",
      "propiedad-personalizada:: valor",
    ].join("\n");

    const updated = FlashcardsManager.applyCardEdit(content, "basic", {
      question: "Nueva pregunta",
      text: "",
    });

    expect(updated).toContain("Nueva pregunta");
    expect(updated).not.toContain("Respuesta");
    expect(updated).toContain("image-occlusions::");
    expect(updated).toContain("propiedad-personalizada:: valor");
  });

  it("edita texto cloze sin perder marcadores ni propiedades", () => {
    const content = [
      "El algoritmo usa ==estabilidad== y {{c1::dificultad}}. #card",
      "card-s:: 1.2",
      "card-learn-step:: 0",
    ].join("\n");

    const fields = FlashcardsManager.readEditableFields(content, "cloze");
    expect(fields.text).toContain("==estabilidad==");
    expect(fields.question).toBe(fields.text);

    const updated = FlashcardsManager.applyCardEdit(content, "cloze", {
      question: fields.text,
      text: "El algoritmo usa ==estabilidad==, ==dificultad== y ==lapsos==. #card",
    });

    expect(updated.split("\n")[0]).toBe(
      "El algoritmo usa ==estabilidad==, ==dificultad== y ==lapsos==. #card"
    );
    expect(updated).toContain("card-s:: 1.2");
    expect(updated).toContain("card-learn-step:: 0");
  });

  it("readEditableFields devuelve el texto completo sin dividir por ::", () => {
    const fields = FlashcardsManager.readEditableFields(
      "¿Qué es A? :: B :: C #card\ncard-s:: 1",
      "basic"
    );
    expect(fields.question).toBe("¿Qué es A? :: B :: C");
  });

  it("no confunde una tarjeta sin espacios con una propiedad", () => {
    const content = "Pregunta::Respuesta #card\ncard-s:: 1.5";
    const fields = FlashcardsManager.readEditableFields(content, "basic");
    expect(fields.question).toBe("Pregunta::Respuesta");

    const updated = FlashcardsManager.applyCardEdit(content, "basic", {
      question: "Pregunta editada",
      text: "",
    });
    expect(updated.split("\n")[0]).toBe("Pregunta editada #card");
    expect(updated).toContain("card-s:: 1.5");
  });

  it("refreshCard conserva la tarjeta activa tras una edición", () => {
    const editablePages: PageData[] = [
      makePage("p1", "Nota A", "Pregunta A #card"),
      makePage("p2", "Nota B", "Pregunta B #card"),
    ];
    const manager = new FlashcardsManager();
    manager.scanVault(editablePages, "new-first");
    manager.reveal();
    manager.rate(3);
    const active = manager.getCurrentCard();
    expect(active?.blockId).toBe("p2-b1");

    editablePages[1].blocks[0].content = "Pregunta B editada #card B";
    manager.refreshCard(editablePages, active!.id, "new-first", true);

    expect(manager.getCurrentCard()?.blockId).toBe("p2-b1");
    expect(manager.getCurrentCard()?.question).toContain("Pregunta B editada");
    expect(manager.isRevealed()).toBe(true);
  });
});

describe("FlashcardsManager - instantáneas FSRS para deshacer repasos", () => {
  const reviewedContent = [
    "Pregunta #card",
    "card-s:: 3.17",
    "card-d:: 5.28",
    "card-reps:: 1",
    "card-lapses:: 0",
    "last-reviewed:: 2026-10-24T14:00:00.000Z",
    "interval-days:: 0.006944444444444444",
    "ease-factor:: 2.5",
    "due-date:: 2026-10-24T14:10:00.000Z",
    "card-learn-step:: 1",
    "image-occlusions:: 0.1,0.1,0.2,0.2,#ff0000",
  ].join("\n");

  it("extrae y restaura solo la programación sin tocar texto ni oclusiones", () => {
    const snapshot = FlashcardsManager.readScheduleSnapshot(reviewedContent);
    expect(snapshot.reps).toBe(1);
    expect(snapshot.lastReviewDate).toBe("2026-10-24T14:00:00.000Z");
    expect(snapshot.intervalDays).toBeCloseTo(0.006944444444444444);

    const cleared = FlashcardsManager.applyScheduleSnapshot(reviewedContent, {});
    expect(cleared).toContain("Pregunta #card");
    expect(cleared).toContain("image-occlusions:: 0.1,0.1,0.2,0.2,#ff0000");
    expect(cleared).not.toContain("card-s::");
    expect(cleared).not.toContain("last-reviewed::");
    expect(FlashcardsManager.readScheduleSnapshot(cleared)).toEqual({});

    const restored = FlashcardsManager.applyScheduleSnapshot(cleared, snapshot);
    expect(FlashcardsManager.scheduleSnapshotsEqual(
      FlashcardsManager.readScheduleSnapshot(restored),
      snapshot
    )).toBe(true);
    expect(restored).toContain("image-occlusions:: 0.1,0.1,0.2,0.2,#ff0000");
    // Las instantáneas antiguas sin `state` se restauran como Learning porque
    // conservan el paso de aprendizaje.
    expect(restored).toContain("card-state:: 1");
  });

  it("detecta programaciones distintas para no pisar cambios de otro dispositivo", () => {
    const first = FlashcardsManager.readScheduleSnapshot(reviewedContent);
    const second = { ...first, reps: 2, lastReviewDate: "2026-10-25T10:00:00.000Z" };
    expect(FlashcardsManager.scheduleSnapshotsEqual(first, second)).toBe(false);
  });

  it("tolera diferencias de redondeo en los valores FSRS (fallo real al deshacer)", () => {
    // Caso observado en una bóveda real: el diario guardó
    // `interval-days:: 0.003819444444444444` y la nota contendía
    // `0.0038194444444444443` tras un recálculo propio. El deshacer mostraba
    // falsamente el aviso de «otro dispositivo».
    const journal = FlashcardsManager.readScheduleSnapshot(
      reviewedContent.replace(
        "interval-days:: 0.006944444444444444",
        "interval-days:: 0.003819444444444444"
      )
    );
    const note = FlashcardsManager.readScheduleSnapshot(
      reviewedContent.replace(
        "interval-days:: 0.006944444444444444",
        "interval-days:: 0.0038194444444444443"
      )
    );
    expect(journal.intervalDays).not.toBe(note.intervalDays);
    expect(FlashcardsManager.scheduleSnapshotsEqual(journal, note)).toBe(true);
  });

  it("tolera el mismo instante expresado con distinta representación ISO", () => {
    const first = FlashcardsManager.readScheduleSnapshot(reviewedContent);
    const second = {
      ...first,
      lastReviewDate: "2026-10-24T16:00:00.000+02:00",
      dueDate: "2026-10-24T16:10:00.000+02:00",
    };
    expect(FlashcardsManager.scheduleSnapshotsEqual(first, second)).toBe(true);
  });

  it("lee números en notación científica sin truncarlos", () => {
    const snapshot = FlashcardsManager.readScheduleSnapshot(
      [
        "Pregunta #card",
        "card-s:: 1.2e-7",
        "card-d:: 5",
        "card-s-fast:: 9.6e-8",
        "last-reviewed:: 2026-10-24T14:00:00.000Z",
        "interval-days:: 6.944444444444444e-7",
      ].join("\n")
    );
    expect(snapshot.stability).toBe(1.2e-7);
    expect(snapshot.stabilityFast).toBe(9.6e-8);
    expect(snapshot.intervalDays).toBe(6.944444444444444e-7);
  });

  it("trata como iguales una instantánea antigua sin stabilityFast y la tarjeta normalizada", () => {
    const current = FlashcardsManager.readScheduleSnapshot(reviewedContent);
    const legacy = { ...current };
    delete legacy.stabilityFast;

    expect(FlashcardsManager.scheduleSnapshotsEqual(current, legacy)).toBe(true);
  });

  it("restaura como Relearning una instantánea sin state con paso y lapsos", () => {
    const restored = FlashcardsManager.applyScheduleSnapshot(
      "Pregunta #card",
      {
        stability: 2.4,
        difficulty: 7.1,
        reps: 8,
        lapses: 2,
        lastReviewDate: "2026-10-01T00:00:00.000Z",
        intervalDays: 0.006944444444444444,
        learningStep: 0,
      }
    );

    expect(restored).toContain("card-state:: 3");
    expect(restored).toContain("card-learn-step:: 0");
  });

  it("persiste stabilityFast y lo elimina al restablecer la tarjeta", () => {
    const updated = FlashcardsManager.updateBlockFSRS(
      "Pregunta #card",
      { stability: 10, difficulty: 5, stabilityFast: 8, reps: 3, lapses: 0, state: 2 },
      42.85,
      2.5
    );

    expect(updated).toContain("card-s-fast:: 8");
    expect(FlashcardsManager.readScheduleSnapshot(updated).stabilityFast).toBe(8);
    expect(FlashcardsManager.clearFSRSProgress(updated)).not.toContain("card-s-fast");
  });
});

describe("FlashcardsManager - modo Aprendizaje", () => {
  it("rate(..., false) avanza sin modificar FSRS ni la fecha de vencimiento", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(pages, "new-first");
    const card = manager.getCurrentCard()!;
    const before = { ...card.fsrs };

    manager.rate(3, false);

    expect(card.fsrs).toEqual(before);
    expect(card.dueDate).toBeUndefined();
    expect(card.lastIntervalDays).toBe(0);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Nota B");

    // La tarjeta sigue vencida: al volver a escanear aparece de nuevo.
    expect(manager.scanVault(pages, "new-first")).toHaveLength(2);
  });

  it("setIncludeAllCards incluye las tarjetas que aún no vencen", () => {
    const schedule = futureSchedule();
    const future = makePage(
      "future",
      "Futura",
      [
        "Pregunta futura #card",
        "card-s:: 10",
        "card-d:: 5",
        "card-reps:: 3",
        "card-lapses:: 0",
        `last-reviewed:: ${schedule.lastReviewed}`,
        "interval-days:: 30",
        `due-date:: ${schedule.dueDate}`,
        "card-state:: 2",
      ].join("\n")
    );
    const manager = new FlashcardsManager();

    manager.scanVault([future], "new-first");
    expect(manager.getCardsCount()).toBe(0);

    manager.setIncludeAllCards(true);
    expect(manager.getCardsCount()).toBe(1);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Futura");

    manager.setIncludeAllCards(false);
    expect(manager.getCardsCount()).toBe(0);
  });

  it("al desactivar el modo, restartWithAllCards vuelve a mostrar todas las tarjetas", () => {
    const manager = new FlashcardsManager();
    manager.setIncludeAllCards(true);
    manager.scanVault(pages, "new-first");
    expect(manager.getCardsCount()).toBe(2);

    // Practica las dos tarjetas sin guardar.
    manager.rate(3, false);
    manager.rate(3, false);
    expect(manager.getCurrentCard()).toBeNull();

    // Desactivar: se reconstruye la cola con todas para repasar de verdad.
    manager.setIncludeAllCards(false);
    manager.restartWithAllCards();
    expect(manager.getCardsCount()).toBe(2);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Nota A");
  });
});

describe("FlashcardsManager - respuestas con jerarquía", () => {
  it("genera listas HTML anidadas para los bullets hijos de una tarjeta básica", () => {
    const page: PageData = {
      id: "p-nested",
      title: "Nested",
      path: "notes/Nested.md",
      blocks: [
        {
          id: "root",
          type: "text",
          content: "Particularidad Humana #card",
          children: [
            {
              id: "child-1",
              type: "text",
              content: "Concepto clave",
              children: [
                {
                  id: "grandchild-1",
                  type: "text",
                  content: "Detalle",
                  children: [],
                },
              ],
            },
            { id: "child-2", type: "text", content: "Otra idea", children: [] },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const [card] = manager.scanVault([page], "new-first");

    expect(card.cardType).toBe("basic");
    expect(card.question).toBe("Particularidad Humana");
    expect(card.answer).toBe(
      '<ul class="flashcard-answer-list">' +
        "<li>Concepto clave" +
        '<ul class="flashcard-answer-list"><li>Detalle</li></ul>' +
        "</li>" +
        "<li>Otra idea</li>" +
        "</ul>"
    );
  });



  it("genera una lista anidada en las notas hijas de una tarjeta cloze", () => {
    const page: PageData = {
      id: "p-cloze-nested",
      title: "Cloze anidada",
      path: "notes/Cloze anidada.md",
      blocks: [
        {
          id: "root",
          type: "text",
          content: "El algoritmo usa ==estabilidad==. #card",
          children: [
            {
              id: "child-1",
              type: "text",
              content: "Nota hija",
              children: [
                {
                  id: "grandchild-1",
                  type: "text",
                  content: "Nota nieta",
                  children: [],
                },
              ],
            },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const [card] = manager.scanVault([page], "new-first");

    expect(card.cardType).toBe("cloze");
    expect(card.answer).toContain(
      '<ul class="flashcard-answer-list">' +
        "<li>Nota hija" +
        '<ul class="flashcard-answer-list"><li>Nota nieta</li></ul>' +
        "</li>" +
        "</ul>"
    );
  });

  it("renderiza un bullet hijo de imagen como <img> con la ruta del vault", () => {
    const page: PageData = {
      id: "p-child-image",
      title: "Con imagen",
      path: "notes/Con imagen.md",
      blocks: [
        {
          id: "root",
          type: "text",
          content: "Pregunta #card",
          children: [
            {
              id: "img",
              type: "image",
              content: "assets/foto.png\ntexto debajo de la imagen",
              imageAlt: "foto",
              children: [],
            },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const [card] = manager.scanVault([page], "new-first");

    expect(card.answer).toContain(
      '<img class="flashcard-child-image" data-image-source="assets/foto.png" alt="foto">'
    );
    expect(card.answer).toContain("texto debajo de la imagen");
    expect(card.answer).not.toContain("<li>assets/foto.png</li>");
  });

  it("renderiza imágenes hijas también en las tarjetas cloze", () => {
    const page: PageData = {
      id: "p-cloze-image",
      title: "Cloze con imagen",
      path: "notes/Cloze con imagen.md",
      blocks: [
        {
          id: "root",
          type: "text",
          content: "La ==estabilidad== importa #card",
          children: [
            {
              id: "img",
              type: "image",
              content: "assets/foto.png\ntexto de la cloze",
              children: [],
            },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const [card] = manager.scanVault([page], "new-first");

    expect(card.cardType).toBe("cloze");
    expect(card.answer).toContain('<ul class="flashcard-answer-list">');
    expect(card.answer).toContain('data-image-source="assets/foto.png"');
    expect(card.answer).toContain("texto de la cloze");
  });
});

describe("FlashcardsManager - persistencia del estado FSRS", () => {
  const learningContent = [
    "Pregunta #card",
    "card-s:: 3.71",
    "card-d:: 5.16",
    "card-reps:: 1",
    "card-lapses:: 0",
    "last-reviewed:: 2020-01-01T00:00:00.000Z",
    "interval-days:: 0.006944444444444444",
    "ease-factor:: 2.5",
    "due-date:: 2020-01-01T00:10:00.000Z",
    "card-state:: 1",
    "card-learn-step:: 1",
  ].join("\n");

  it("conserva Learning y el paso al recargar la bóveda", () => {
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("learning", "Aprendizaje", learningContent)], "new-first");

    const card = manager.getCurrentCard();
    expect(card?.fsrs).toMatchObject({ state: 1, learningStep: 1 });
  });

  it("migra tarjetas antiguas con card-learn-step a Learning", () => {
    const legacy = learningContent
      .split("\n")
      .filter((line) => !line.startsWith("card-state::"))
      .join("\n");
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("legacy", "Antigua", legacy)], "new-first");

    const card = manager.getCurrentCard();
    expect(card?.fsrs).toMatchObject({ state: 1, learningStep: 1 });
  });

  it("infiere Relearning cuando hay card-learn-step y lapsos sin card-state", () => {
    const legacy = learningContent
      .split("\n")
      .filter((line) => !line.startsWith("card-state::"))
      .map((line) => (line.startsWith("card-lapses::") ? "card-lapses:: 2" : line))
      .join("\n");
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("legacy-relearning", "Antigua", legacy)], "new-first");

    const card = manager.getCurrentCard();
    expect(card?.fsrs).toMatchObject({ state: 3, learningStep: 1, lapses: 2 });
  });

  it("escribe card-state al programar y lo elimina al borrar el progreso", () => {
    const updated = FlashcardsManager.updateBlockFSRS(
      "Pregunta #card",
      {
        stability: 3.71,
        difficulty: 5.16,
        reps: 1,
        lapses: 0,
        state: 1,
        learningStep: 1,
        lastReviewDate: "2026-10-25T10:00:00.000Z",
      },
      0.006944444444444444,
      2.5
    );

    expect(updated).toContain("card-state:: 1");
    expect(updated).toContain("card-learn-step:: 1");
    expect(FlashcardsManager.readScheduleSnapshot(updated).state).toBe(1);

    const cleared = FlashcardsManager.clearFSRSProgress(updated);
    expect(cleared).not.toContain("card-state::");
    expect(cleared).not.toContain("card-learn-step::");
    expect(cleared).toBe("Pregunta #card");
  });
});

describe("FlashcardsManager - contexto del bullet padre (T16)", () => {
  it("usa el bullet padre inmediato y no la respuesta de una tarjeta padre", () => {
    const page: PageData = {
      id: "p-parent",
      title: "Contexto",
      path: "notes/Contexto.md",
      blocks: [
        {
          id: "parent",
          type: "text",
          content: "Tema principal #card",
          children: [
            {
              id: "child",
              type: "text",
              content: "Pregunta hija #card",
              children: [],
            },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const cards = manager.scanVault([page], "new-first");
    const child = cards.find((card) => card.blockId === "child");

    expect(child?.parentContent).toBe("Tema principal");
  });

  it("renderiza el Markdown del bullet padre, no el texto tal cual", () => {
    const page: PageData = {
      id: "p-parent-md",
      title: "Contexto MD",
      path: "notes/Contexto MD.md",
      frontmatter: [],
      blocks: [
        {
          id: "parent",
          type: "text",
          content: "Detalles de [[Rust Core]] y **atomicidad**",
          children: [{ id: "child", type: "text", content: "Pregunta #card", children: [] }],
        },
      ],
    };

    const cards = new FlashcardsManager().scanVault([page], "new-first");
    const child = cards.find((card) => card.blockId === "child");

    expect(child?.parentContent).toContain("markdown-wikilink");
    expect(child?.parentContent).toContain("<strong>atomicidad</strong>");
    expect(child?.parentContent).not.toContain("[[Rust Core]]");
  });

  it("acota el contexto del padre a 10 palabras", () => {
    const page: PageData = {
      id: "p-parent-long",
      title: "Contexto largo",
      path: "notes/Contexto largo.md",
      frontmatter: [],
      blocks: [
        {
          id: "parent",
          type: "text",
          content: "Palabra ".repeat(40).trim(),
          children: [{ id: "child", type: "text", content: "Pregunta #card", children: [] }],
        },
      ],
    };

    const cards = new FlashcardsManager().scanVault([page], "new-first");
    const child = cards.find((card) => card.blockId === "child");
    const text = child!.parentContent!;

    expect(text.endsWith("…")).toBe(true);
    expect(text.slice(0, -1).trim().split(/\s+/)).toHaveLength(10);
  });

  it("no añade ellipsis cuando el contexto tiene exactamente 10 palabras", () => {
    const page: PageData = {
      id: "p-parent-ten",
      title: "Contexto de 10 palabras",
      path: "notes/Contexto 10.md",
      frontmatter: [],
      blocks: [
        {
          id: "parent",
          type: "text",
          content: "Una dos tres cuatro cinco seis siete ocho nueve diez",
          children: [{ id: "child", type: "text", content: "Pregunta #card", children: [] }],
        },
      ],
    };

    const cards = new FlashcardsManager().scanVault([page], "new-first");
    const child = cards.find((card) => card.blockId === "child");

    expect(child?.parentContent).toBe("Una dos tres cuatro cinco seis siete ocho nueve diez");
  });

  it("omite imágenes y bullets sin texto visible", () => {
    const page: PageData = {
      id: "p-parent-image",
      title: "Imagen",
      path: "notes/Imagen.md",
      blocks: [
        {
          id: "image-parent",
          type: "image",
          content: "![[foto.png]]",
          children: [
            { id: "child", type: "text", content: "Pregunta #card", children: [] },
          ],
        },
      ],
    };

    const manager = new FlashcardsManager();
    const [card] = manager.scanVault([page], "new-first");
    expect(card.parentContent).toBeUndefined();
  });
});

describe("FlashcardsManager - rechequeo de tarjetas vencidas (T23)", () => {
  it("no muta la cola si no hay vencidas y la reconstruye cuando las hay", () => {
    const page = makePage("p-due", "Vencidas", "Pregunta #card");
    const manager = new FlashcardsManager();
    const detected = manager.scanPages([page]);
    manager.setDetectedCards(detected, "new-first");

    expect(manager.getCardsCount()).toBe(1);
    // Agota la cola sin programar nada nuevo.
    manager.reveal();
    manager.rate(3);
    expect(manager.getCurrentCard()).toBeNull();

    // Simula que el reloj avanza: la tarjeta vuelve a estar vencida.
    const card = manager.getAllCards()[0];
    card.dueDate = "2000-01-01T00:00:00.000Z";
    card.fsrs.lastReviewDate = "2000-01-01T00:00:00.000Z";
    card.lastIntervalDays = 0;

    expect(manager.countDueCards()).toBe(1);
    expect(manager.refreshDueQueue("new-first")).toBe(1);
    expect(manager.getCurrentCard()?.id).toBe(card.id);
    expect(manager.getCardsCount()).toBe(1);
  });

  it("deja la cola vacía cuando ninguna tarjeta está vencida", () => {
    const manager = new FlashcardsManager();
    manager.setDetectedCards(manager.scanPages([makePage("p-future", "Futura", "P :: R")]));
    manager.reveal();
    manager.rate(3);

    expect(manager.countDueCards()).toBe(0);
    expect(manager.refreshDueQueue("new-first")).toBe(0);
    expect(manager.getCurrentCard()).toBeNull();
  });

  it("reincorpora una tarjeta vencida al final sin reordenar la cola ni duplicar pendientes", () => {
    const manager = new FlashcardsManager();
    manager.setDetectedCards(manager.scanPages([
      makePage("p-a", "A", "A #card"),
      makePage("p-b", "B", "B #card"),
      makePage("p-c", "C", "C #card"),
    ]), "new-first");
    const ids = manager.getAllCards().map((card) => card.id);
    expect(ids).toHaveLength(3);

    manager.reveal();
    manager.rate(1);
    expect(manager.getCurrentIndex()).toBe(1);
    expect(manager.getCurrentCard()?.id).toBe(ids[1]);

    const rated = manager.getAllCards().find((card) => card.id === ids[0])!;
    rated.dueDate = "2000-01-01T00:00:00.000Z";
    rated.fsrs.lastReviewDate = "2000-01-01T00:00:00.000Z";
    rated.lastIntervalDays = 0;

    expect(manager.appendDueCards()).toBe(1);
    // El contador crece en uno porque esa tarjeta vuelve a estar pendiente;
    // lo que no debe cambiar es la tarjeta actual ni el orden de las otras.
    expect(manager.getCardsCount()).toBe(4);
    expect(manager.getCurrentIndex()).toBe(1);
    expect(manager.getCurrentCard()?.id).toBe(ids[1]);
    // La tarjeta vencida se añade al final, no delante de las pendientes.
    manager.reveal();
    manager.rate(3);
    expect(manager.getCurrentCard()?.id).toBe(ids[2]);
    manager.reveal();
    manager.rate(3);
    expect(manager.getCurrentCard()?.id).toBe(ids[0]);
    expect(manager.appendDueCards()).toBe(0);
  });

  it("no altera el total ni la identidad de las tarjetas al reaplicar la misma detección", () => {
    const pages = [
      makePage("p-a", "A", "A :: a"),
      makePage("p-b", "B", "B :: b"),
      makePage("p-c", "C", "C :: c"),
    ];
    const manager = new FlashcardsManager();
    const detected = manager.scanPages(pages);
    manager.setDetectedCards(detected, "new-first");
    const count = manager.getCardsCount();
    const ids = manager.getAllCards().map((card) => card.id).sort();

    manager.setDetectedCards(detected, "new-first");
    expect(manager.getAllCards()).toBe(detected);
    expect(manager.getCardsCount()).toBe(count);

    manager.setDetectedCards(manager.scanPages([...pages].reverse()), "new-first");
    expect(manager.getAllCardsCount()).toBe(count);
    expect(manager.getAllCards().map((card) => card.id).sort()).toEqual(ids);
  });
});

describe("FlashcardsManager - ajustes globales sin mazo activo", () => {
  const reviewContent = (): string => {
    const reviewed = new Date();
    reviewed.setDate(reviewed.getDate() - 20);
    reviewed.setHours(12, 0, 0, 0);
    return [
      "Pregunta #card",
      "card-s:: 20",
      "card-d:: 5",
      "card-state:: 2",
      `last-reviewed:: ${reviewed.toISOString()}`,
      "interval-days:: 20",
      `due-date:: ${new Date().toISOString()}`,
    ].join("\n");
  };

  it("aplica los parámetros globales a los intervalos del siguiente repaso", () => {
    const manager = new FlashcardsManager();
    manager.setDetectedCards(
      manager.scanPages([makePage("p-global", "Global", reviewContent())])
    );
    const before = manager.getRatingPreviews();
    const base = manager.getFSRSParameters();
    manager.setFSRSParameters({ ...base, requestRetention: 0.7, maximumInterval: 5 });
    const after = manager.getRatingPreviews();

    expect(manager.getFSRSParameters().requestRetention).toBe(0.7);
    expect(after?.[3].intervalDays).toBeLessThanOrEqual(5);
    expect(after?.[3].intervalDays).not.toBe(before?.[3].intervalDays);
  });
});

describe("grupos de oclusión en tarjetas", () => {
  const makeOcclusionPage = (regions: unknown[], mode = "hide-one") =>
    makePage(
      "p-groups",
      "Grupos",
      `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}\nocclusion-mode:: ${mode}`
    );

  it("crea una tarjeta por cId, no por región", () => {
    const regions = [
      { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
      { source: "assets/x.png", x: 0.4, y: 0.1, width: 0.2, height: 0.2, cId: 1 },
      { source: "assets/x.png", x: 0.7, y: 0.1, width: 0.2, height: 0.2, cId: 2 },
    ];
    const manager = new FlashcardsManager();
    manager.scanVault([makeOcclusionPage(regions)], "new-first");
    const cards = manager.getAllCards().filter((card) => card.cardType === "image-occlusion");

    expect(cards).toHaveLength(2);
    expect(cards[0].imageOcclusions).toHaveLength(2);
    expect(cards[0].occlusionAllRegions).toHaveLength(3);
    expect(cards[0].fingerprint).not.toBe(cards[1].fingerprint);
  });

  it("conserva una tarjeta por región cuando no hay grupos", () => {
    const regions = [
      { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
      { source: "assets/x.png", x: 0.6, y: 0.1, width: 0.2, height: 0.2 },
    ];
    const manager = new FlashcardsManager();
    manager.scanVault([makeOcclusionPage(regions)], "new-first");
    expect(manager.getAllCards()).toHaveLength(2);
  });

  it("propaga el modo de oclusión a la tarjeta", () => {
    const regions = [{ source: "assets/x.png", x: 0.1, y: 0.1, width: 0.2, height: 0.2, cId: 1 }];
    const manager = new FlashcardsManager();
    manager.scanVault([makeOcclusionPage(regions, "hide-all")], "new-first");
    expect(manager.getAllCards()[0].occlusionMode).toBe("hide-all");
  });
});

describe("vencimiento con precisión de tiempo (due <= now)", () => {
  const iso = (ms: number) => new Date(ms).toISOString();
  function dueManager(content: string): FlashcardsManager {
    const page = makePage("p-due-time", "DueTime", content);
    const manager = new FlashcardsManager();
    manager.setDetectedCards(manager.scanPages([page]), "new-first");
    return manager;
  }

  it("no vence una tarjeta programada a +1/+2/+5 minutos hasta ese momento", () => {
    const now = Date.now();
    for (const minutes of [1, 2, 5]) {
      const manager = dueManager(
        `T #card\nlast-reviewed:: ${iso(now)}\ninterval-days:: ${minutes / 1440}\ndue-date:: ${iso(now + minutes * 60_000)}`
      );
      expect(manager.countDueCards()).toBe(0);
    }
  });

  it("vence justo ahora (due == now) y si ya pasó", () => {
    const now = Date.now();
    expect(
      dueManager(`T #card\nlast-reviewed:: ${iso(now - 1000)}\ninterval-days:: ${1 / 1440}\ndue-date:: ${iso(now)}`).countDueCards()
    ).toBe(1);
    expect(
      dueManager(`T #card\nlast-reviewed:: ${iso(now - 60_000)}\ninterval-days:: ${1 / 1440}\ndue-date:: ${iso(now - 1)}`).countDueCards()
    ).toBe(1);
  });

  it("una tarjeta pospuesta 1 minuto no está vencida antes y reaparece pasado el tiempo", () => {
    const manager = dueManager("Tarjeta real #card");
    manager.reveal();
    manager.rate(1); // «Otra vez» → +1 min
    const now = Date.now();
    const rated = manager.getAllCards()[0];
    expect(rated.dueMs ?? 0).toBeGreaterThan(now);
    // no vencida antes del momento
    expect(manager.appendDueCards(new Date(now))).toBe(0);
    // reaparece pasado el tiempo (una vez, sin duplicar)
    expect(manager.appendDueCards(new Date((rated.dueMs ?? now) + 1000))).toBe(1);
    expect(manager.getCards().filter((c) => c.id === rated.id)).toHaveLength(1);
  });

  it("simula dos pasos Again cortos y recoge la tarjeta al vencer cada uno", () => {
    vi.useFakeTimers();
    try {
      const start = new Date("2026-01-02T12:00:00.000Z");
      vi.setSystemTime(start);
      const manager = dueManager("Tarjeta de simulación #card");
      const id = manager.getCurrentCard()!.id;

      manager.reveal();
      manager.rate(1);
      const firstDue = manager.getAllCards()[0].dueMs!;
      expect(firstDue).toBeGreaterThan(start.getTime());
      expect(firstDue - start.getTime()).toBeLessThan(86_400_000);
      expect(manager.getNextDueMs()).toBe(firstDue);
      expect(manager.appendDueCards(new Date(firstDue - 1))).toBe(0);

      vi.setSystemTime(firstDue);
      expect(manager.appendDueCards()).toBe(1);
      expect(manager.getCurrentCard()?.id).toBe(id);

      manager.reveal();
      manager.rate(1);
      const secondDue = manager.getAllCards()[0].dueMs!;
      expect(secondDue).toBeGreaterThan(firstDue);
      expect(secondDue - firstDue).toBeLessThan(86_400_000);
      expect(manager.getNextDueMs()).toBe(secondDue);
      vi.setSystemTime(secondDue);
      expect(manager.appendDueCards()).toBe(1);
      expect(manager.getCardsCount()).toBe(3);
      expect(manager.getCurrentCard()?.id).toBe(id);
    } finally {
      vi.useRealTimers();
    }
  });

  it("simula Again, Hard, Good y Easy en tarjetas nuevas de una bóveda en memoria", () => {
    vi.useFakeTimers();
    try {
      const start = new Date("2026-01-03T09:00:00.000Z");
      vi.setSystemTime(start);
      // Cuatro notas distintas: las hermanas de una misma nota se entierran.
      const pages = ([1, 2, 3, 4] as const).map((index) =>
        makePage(`p-simulation-${index}`, `Simulation ${index}`, `Pregunta ${index} #card`)
      );
      const manager = new FlashcardsManager();
      manager.setDetectedCards(manager.scanPages(pages), "new-first");
      const intervals: number[] = [];

      for (const rating of [1, 2, 3, 4] as const) {
        const card = manager.getCurrentCard();
        expect(card).not.toBeNull();
        manager.reveal();
        const result = manager.rate(rating);
        expect(result).not.toBeNull();
        intervals.push(result!.intervalDays);
        expect(result!.card.dueMs).toBeGreaterThan(Date.now());
      }

      expect(intervals.every((interval) => Number.isFinite(interval) && interval > 0)).toBe(true);
      expect(intervals[0]).toBeLessThan(1);
      const earliestDue = Math.min(...manager.getAllCards().map((card) => card.dueMs ?? Infinity));
      vi.setSystemTime(earliestDue);
      expect(manager.appendDueCards()).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("busca el vencimiento futuro más próximo y omite tarjetas ya pendientes", () => {
    const now = Date.now() + 10_000;
    const pages = [1, 10, 60].map((minutes, index) =>
      makePage(
        `p-future-${index}`,
        `Future${index}`,
        `T${index} #card\nlast-reviewed:: ${iso(now - 60_000)}\ninterval-days:: ${minutes / 1440}\ndue-date:: ${iso(now + minutes * 60_000)}`
      )
    );
    const manager = new FlashcardsManager();
    const cards = manager.scanPages(pages);
    manager.setDetectedCards(cards, "new-first");

    expect(manager.getNextDueMs(now)).toBe(now + 60_000);
    expect(manager.appendDueCards(new Date(now + 60_000))).toBe(1);
    expect(manager.getNextDueMs(now + 60_000)).toBe(now + 10 * 60_000);
  });

  it("comprueba una sola vez cada tarjeta al añadir vencidas", () => {
    const now = Date.now();
    const manager = new FlashcardsManager();
    const card = manager.scanPages([
      makePage("p-single-check", "SingleCheck", `T #card\ndue-date:: ${iso(now - 1)}`),
    ])[0];
    let checks = 0;
    const dueMs = card.dueMs;
    Object.defineProperty(card, "dueMs", {
      get: () => {
        checks += 1;
        return dueMs;
      },
    });
    manager.setDetectedCards([card], "new-first");
    checks = 0;

    expect(manager.appendDueCards()).toBe(0);
    expect(checks).toBe(1);
  });

  it("interval-days:: 0 no convierte una tarjeta con due-date futuro en siempre vencida", () => {
    const now = Date.now();
    const manager = dueManager(
      `T #card\nlast-reviewed:: ${iso(now)}\ninterval-days:: 0\ndue-date:: ${iso(now + 60_000)}`
    );
    expect(manager.countDueCards()).toBe(0);
  });

  it("sin due-date, una tarjeta nueva está vencida", () => {
    expect(dueManager("T #card").countDueCards()).toBe(1);
  });

  it("expone pending/unique sin inflar total y resetReviewQueue sin tocar FSRS", () => {
    // Notas separadas: el entierro de hermanas no debe alterar estos contadores.
    const pages = ([1, 2, 3, 4] as const).map((index) =>
      makePage(`p-counters-${index}`, `Counters ${index}`, `T${index} #card`)
    );
    const manager = new FlashcardsManager();
    manager.setDetectedCards(manager.scanPages(pages), "new-first");

    expect(manager.getPendingCount()).toBe(4);
    expect(manager.getUniqueCardCount()).toBe(4);
    expect(manager.getReviewedEntryCount()).toBe(0);
    expect(manager.getRepetitionCount()).toBe(0);

    manager.reveal();
    manager.rate(3); // Bien/FSRS future no pending ahora
    manager.reveal();
    manager.rate(3);

    expect(manager.getCardsCount()).toBe(4);
    expect(manager.getPendingCount()).toBe(2); // no `reviewCards.length`
    expect(manager.getUniqueCardCount()).toBe(4);
    expect(manager.getReviewedEntryCount()).toBe(2);
    expect(manager.getRepetitionCount()).toBe(0);

    const reset = manager.resetReviewQueue("new-first");
    expect(reset).toBe(2); // solo 2 pendientes; las 2 futuras no vencidas no entran
    expect(manager.getPendingCount()).toBe(2);
    expect(manager.getReviewedEntryCount()).toBe(0);
    expect(manager.getUniqueCardCount()).toBe(2);
  });

  it("learn-ahead recolecta próximas solo si se pide; default 0 no anticipa", () => {
    const manager = dueManager("Tarjeta real #card");
    manager.reveal();
    manager.rate(1); // «Otra vez» → +1 min
    const now = Date.now();
    const rated = manager.getAllCards()[0];
    expect(manager.appendDueCards(new Date(now), 0)).toBe(0);
    expect(manager.appendDueCards(new Date(now), 60_000)).toBe(1);
    expect(manager.getNextDueMs(now, 60_000)).toBeNull();
    expect(rated.dueMs ?? 0).toBeGreaterThan(now);
  });

  it("resetReviewQueue no reinicia FSRS ni toca el bloque", () => {
    const manager = dueManager("T #card\nlast-reviewed:: 2026-01-01T00:00:00.000Z\ninterval-days:: 1\ndue-date:: 2026-01-02T00:00:00.000Z\ncard-s:: 9\ncard-d:: 4");
    manager.reveal();
    manager.rate(1);
    const before = JSON.stringify(manager.getAllCards()[0].fsrs);
    const dueBefore = manager.getAllCards()[0].dueMs;
    manager.appendDueCards(new Date(Date.now() + 60_000));
    manager.resetReviewQueue("new-first");
    const afterCard = manager.getAllCards()[0];
    expect(JSON.stringify(afterCard.fsrs)).toBe(before);
    expect(afterCard.dueMs).toBe(dueBefore);
  });

  it("appendDueCards no reañade no vencidas con includeAllCards (Aprendizaje)", () => {
    const manager = dueManager("T #card\ndue-date:: 2999-01-01T00:00:00.000Z");
    manager.setIncludeAllCards(true); // Aprendizaje: `applyPageFilter` incluye no-vencidas
    expect(manager.getCardsCount()).toBeGreaterThan(0); // pero `appendDueCards` no
    expect(manager.appendDueCards(new Date())).toBe(0);
  });
});

describe("límites diarios", () => {
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000).toISOString();
  const card = (
    id: string,
    options: { last?: string; reps: number }
  ): Flashcard =>
    ({
      id,
      pageTitle: "Página",
      blockId: `b-${id}`,
      cardType: "basic",
      question: id,
      answer: "",
      lastIntervalDays: 1,
      easeFactor: 2.5,
      fsrs: {
        stability: 1,
        difficulty: 5,
        reps: options.reps,
        lapses: 0,
        lastReviewDate: options.last,
        state: options.last ? 2 : 0,
      },
    }) as Flashcard;

  it("cuenta nuevas y repasos vistos hoy e ignora otros días", () => {
    const usage = dailyLimitUsage([
      card("a", { last: today.toISOString(), reps: 1 }),
      card("b", { last: today.toISOString(), reps: 4 }),
      card("c", { last: yesterday, reps: 2 }),
      card("d", { reps: 0 }),
    ]);
    expect(usage).toEqual({ newUsed: 1, reviewsUsed: 1 });
  });

  it("recorta a los cupos restantes conservando el orden", () => {
    const cards = [
      card("n1", { reps: 0 }),
      card("r1", { last: yesterday, reps: 3 }),
      card("n2", { reps: 0 }),
      card("r2", { last: yesterday, reps: 2 }),
    ];
    const limited = applyDailyLimits(
      cards,
      { newPerDay: 3, reviewsPerDay: 2 },
      { newUsed: 2, reviewsUsed: 1 }
    );
    expect(limited.map((item) => item.id)).toEqual(["n1", "r1"]);
  });

  it("0 o null significan sin límite", () => {
    const cards = [card("n1", { reps: 0 }), card("r1", { last: yesterday, reps: 3 })];
    expect(
      applyDailyLimits(cards, { newPerDay: 0, reviewsPerDay: 0 }, { newUsed: 99, reviewsUsed: 99 })
        .map((item) => item.id)
    ).toEqual(["n1", "r1"]);
    expect(applyDailyLimits(cards, null, { newUsed: 99, reviewsUsed: 99 })).toHaveLength(2);
  });
});

describe("sanguijuelas", () => {
  it("marca las tarjetas de una nota con leech: true pero las mantiene en la cola", () => {
    const manager = new FlashcardsManager();
    const leeched = makePage("p3", "Nota C", "Pregunta C #card");
    leeched.frontmatter = ["leech: true"];
    manager.scanVault([...pages, leeched], "new-first");
    expect(manager.getAllCardsCount()).toBe(3);
    expect(manager.getCardsCount()).toBe(3);
    expect(manager.getAllCards().filter((card) => card.leeched)).toHaveLength(1);
  });
});

describe("suspensión", () => {
  it("excluye de la cola las tarjetas suspendidas", () => {
    const manager = new FlashcardsManager();
    const suspended = makePage("p5", "Nota E", "Pregunta E #card");
    suspended.frontmatter = ["suspended: true"];
    manager.scanVault([...pages, suspended], "new-first");
    expect(manager.getAllCardsCount()).toBe(3);
    expect(manager.getCardsCount()).toBe(2);
  });
});

describe("prioridad de la cola", () => {
  it("ordena intradía, interday y después repasos y nuevas", () => {
    const now = new Date();
    const dueSoon = new Date(now.getTime() - 5 * 60_000).toISOString();
    const lastReview = new Date(now.getTime() - 10 * 60_000).toISOString();
    const yesterday = new Date(now.getTime() - 86_400_000).toISOString();
    const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString();

    const newPage = makePage("p-a", "Nueva", "Nueva #card");
    const reviewPage = makePage(
      "p-b",
      "Repaso",
      `Repaso #card\ncard-state:: 2\ndue-date:: ${yesterday}\nlast-reviewed:: ${yesterday}\ninterval-days:: 1`
    );
    const intradayPage = makePage(
      "p-c",
      "Intradía",
      `Intradía #card\ncard-state:: 1\ndue-date:: ${dueSoon}\nlast-reviewed:: ${lastReview}`
    );
    const interdayPage = makePage(
      "p-d",
      "Interday",
      `Interday #card\ncard-state:: 1\ndue-date:: ${yesterday}\nlast-reviewed:: ${twoDaysAgo}`
    );

    const manager = new FlashcardsManager();
    manager.scanVault([newPage, reviewPage, interdayPage, intradayPage], "new-first");

    const first = manager.getCurrentCard();
    const secondId = manager.getNextCardId(first?.id ?? "");
    const second = manager.getAllCards().find((card) => card.id === secondId);
    expect(first?.pageTitle).toBe("Intradía");
    expect(second?.pageTitle).toBe("Interday");
  });
});

describe("entierro de hermanas", () => {
  it("no entierra bullets independientes de la misma nota", () => {
    const page: PageData = {
      id: "p-two",
      title: "Dos tarjetas",
      path: "notes/Dos.md",
      blocks: [
        { id: "b1", type: "text", content: "Uno #card", children: [] },
        { id: "b2", type: "text", content: "Dos #card", children: [] },
      ],
    };
    const manager = new FlashcardsManager();
    manager.scanVault([page, makePage("p-other", "Otra", "Tres #card")], "new-first");
    expect(manager.getPendingCount()).toBe(3);

    manager.reveal();
    manager.rate(3);

    // Básicas de bullets distintos no son hermanas: la segunda sigue pendiente.
    expect(manager.getPendingCount()).toBe(2);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Dos tarjetas");
  });

  it("no entierra las cloze por bloque ==…== de la misma nota", () => {
    const page: PageData = {
      id: "p-eq",
      title: "Resaltados",
      path: "notes/Resaltados.md",
      blocks: [
        { id: "b1", type: "text", content: "==Uno==", children: [] },
        { id: "b2", type: "text", content: "==Dos==", children: [] },
      ],
    };
    const manager = new FlashcardsManager();
    manager.scanVault([page, makePage("p-other", "Otra", "Tres #card")], "new-first");
    expect(manager.getPendingCount()).toBe(3);

    manager.reveal();
    manager.rate(3);

    // Cada `==…==` es una tarjeta única de su bloque: sin hermanas que enterrar.
    expect(manager.getPendingCount()).toBe(2);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Resaltados");
  });

  it("entierra las regiones de la misma oclusión", () => {
    const regions = [
      { source: "assets/x.png", x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
      { source: "assets/x.png", x: 0.6, y: 0.6, width: 0.3, height: 0.3 },
    ];
    const occlusionPage = makePage(
      "p-occ-bury",
      "Oclusión",
      `![[assets/x.png]]\nimage-occlusions:: ${JSON.stringify(regions)}`
    );
    const manager = new FlashcardsManager();
    manager.scanVault(
      [occlusionPage, makePage("p-other", "Otra", "Tres #card")],
      "new-first"
    );
    expect(manager.getPendingCount()).toBe(3);

    manager.reveal();
    manager.rate(3);

    // La otra región del mismo bloque comparte programación: se entierra.
    expect(manager.getPendingCount()).toBe(1);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Otra");
  });

  it("entierra las eliminaciones cloze hermanas del mismo bloque", () => {
    const manager = new FlashcardsManager();
    manager.scanVault(
      [
        makePage("p-brace", "Llaves", "La {{a}} y la {{b}} importan"),
        makePage("p-other", "Otra", "Tres #card"),
      ],
      "new-first"
    );
    expect(manager.getPendingCount()).toBe(3);

    manager.reveal();
    manager.rate(3);

    expect(manager.getPendingCount()).toBe(1);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Otra");
  });
});

describe("cloze por llaves {{…}}", () => {
  it("genera una tarjeta por eliminación y la pregunta oculta solo la suya", () => {
    const page = makePage("p-brace", "Llaves", "La {{a}} y la {{b}} importan");
    const manager = new FlashcardsManager();
    manager.scanVault([page], "new-first");
    const blockId = page.blocks[0].id;
    const cards = manager.getAllCards();

    expect(cards).toHaveLength(2);
    expect(cards.map((card) => card.id)).toEqual([
      `fc-cloze-${page.id}-${blockId}-1`,
      `fc-cloze-${page.id}-${blockId}-2`,
    ]);
    expect(cards.every((card) => card.cardType === "cloze")).toBe(true);

    const firstQuestion = cards[0].question;
    expect(firstQuestion).toContain("cloze-gap");
    expect(firstQuestion).toContain("cloze-revealed");
    expect(firstQuestion).toContain("b");
    expect(firstQuestion).not.toContain(">a<");

    const secondQuestion = cards[1].question;
    expect(secondQuestion).toContain(">a<");
    expect(secondQuestion).not.toContain(">b<");
  });

  it("sincroniza la programación de todas las eliminaciones del bloque", () => {
    const manager = new FlashcardsManager();
    manager.scanVault([makePage("p-brace", "Llaves", "La {{a}} y la {{b}}")], "new-first");
    manager.reveal();
    manager.rate(3);
    const [first, second] = manager.getAllCards();
    expect(second.fsrs.lastReviewDate).toBe(first.fsrs.lastReviewDate);
    expect(second.dueDate).toBe(first.dueDate);
  });

  it("==…== manda sobre las llaves: una sola tarjeta por bloque", () => {
    const page = makePage("p-both", "Ambas", "==a== y {{b}}");
    const manager = new FlashcardsManager();
    manager.scanVault([page], "new-first");
    expect(manager.getAllCards()).toHaveLength(1);
    expect(manager.getAllCards()[0].id).toBe(`fc-cloze-${page.id}-${page.blocks[0].id}`);
  });
});

describe("filtro global de notas", () => {
  it("excluye la lista negra y respeta la blanca", () => {
    const pages = [
      makePage("a", "A", "A #card"),
      makePage("b", "B", "B #card"),
      makePage("c", "C", "C #card"),
    ];
    const manager = new FlashcardsManager();
    manager.setExcludedPages(["B"]);
    manager.scanVault(pages, "new-first");
    expect(manager.getCardsCount()).toBe(2);

    manager.setIncludedPages(["B"]);
    manager.resetReviewQueue("new-first");
    // Está en la blanca pero también en la negra: gana la negra.
    expect(manager.getCardsCount()).toBe(0);

    manager.setExcludedPages(null);
    manager.resetReviewQueue("new-first");
    expect(manager.getCardsCount()).toBe(1);
  });
});

describe("orden y continuidad de la sesión", () => {
  it("«mixed» conserva el orden y sus rangos al reconstruir la cola", () => {
    const many = Array.from({ length: 12 }, (_value, index) =>
      makePage(`m-${index}`, `Nota ${index}`, `Pregunta ${index} #card`)
    );
    const manager = new FlashcardsManager();
    const random = vi.spyOn(Math, "random");
    try {
      const first = manager.scanVault(many, "mixed").map((card) => card.id);
      const callsAfterFirst = random.mock.calls.length;
      const second = manager.scanVault(many, "mixed").map((card) => card.id);
      expect(second).toEqual(first);
      // Los rangos se asignan una vez por tarjeta, no en cada reconstrucción.
      expect(random.mock.calls.length).toBe(callsAfterFirst);
    } finally {
      random.mockRestore();
    }
  });

  it("resetReviewQueue conserva la tarjeta actual y su estado revelado", () => {
    const manager = new FlashcardsManager();
    const queue = manager.scanVault(pages, "new-first");
    const target = queue[1];
    manager.resetReviewQueue("new-first", { cardId: target.id, revealed: true });
    expect(manager.getCurrentCard()?.id).toBe(target.id);
    expect(manager.isRevealed()).toBe(true);
  });
});

describe("entierro de hermanas", () => {
  const multiCardPage = (id: string, title: string, contents: string[]): PageData => ({
    id,
    title,
    path: `notes/${title}.md`,
    blocks: contents.map((content, index) => ({
      id: `${id}-b${index}`,
      type: "text" as const,
      content,
      children: [],
    })),
  });

  it("no entierra a la hermana si es la única pendiente", () => {
    const manager = new FlashcardsManager();
    manager.scanVault([multiCardPage("p1", "Nota", ["Pregunta 1 #card", "Pregunta 2 #card"])], "new-first");
    expect(manager.getCardsCount()).toBe(2);
    manager.rate(3, false);
    expect(manager.getPendingCount()).toBe(1);
    expect(manager.getCurrentCard()?.pageTitle).toBe("Nota");
  });

});
