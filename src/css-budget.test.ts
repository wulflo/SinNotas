import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Presupuesto de la cascada CSS (Fase 2 de consolidación).
 *
 * `!important` solo se justifica para `[hidden]` y casos documentados. Si este
 * test falla, consolida reglas o justifica el nuevo uso bajando/actualizando el
 * número con una nota en el mismo cambio: nunca se sube en silencio.
 */
const css = readFileSync(fileURLToPath(new URL("./style.css", import.meta.url)), "utf8");

// 146: capa de contraste AA (texto de controles PNB mezclado con el color de
// texto del tema). Se justificó al subir desde 136; no subir más sin revisar.
const IMPORTANT_BUDGET = 146;

describe("presupuesto de la cascada CSS", () => {
  it("no aumenta el número de !important", () => {
    const count = (css.match(/!important/g) || []).length;
    expect(count).toBeLessThanOrEqual(IMPORTANT_BUDGET);
  });
});
