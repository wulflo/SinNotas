import { describe, expect, it } from "vitest";
import { removeLegacyReviewLogBlock } from "../store/legacy-review-purge";

const OPEN = "<!-- SINNOTAS-REVIEW-LOG:v1";
const CLOSE = "-->";

describe("review log clear", () => {
  it("bloque eliminado y resto intacto; CRLF/BOM conservados; idempotente", () => {
    const content = `\uFEFFPregunta #card\r\ncard-s:: 2.5\r\n${OPEN}\r\n{"id":"x"}\r\n${CLOSE}\r\nRespuesta`;
    const once = removeLegacyReviewLogBlock(content);
    expect(once.startsWith("\uFEFF")).toBe(true);
    expect(once).toContain("\r\n");
    expect(once).not.toContain("SINNOTAS-REVIEW-LOG");
    expect(once).toContain("card-s:: 2.5");
    expect(once).toContain("Respuesta");
    expect(removeLegacyReviewLogBlock(once)).toBe(once);
  });

  it("no toca notas sin bloque", () => {
    const content = "Pregunta #card\ncard-s:: 2.5\nRespuesta";
    expect(removeLegacyReviewLogBlock(content)).toBe(content);
  });
});
