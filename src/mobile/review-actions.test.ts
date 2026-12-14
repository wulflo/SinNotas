import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isReviewActionBlockedByBusy } from "./review-actions";

const app = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");
const css = readFileSync(fileURLToPath(new URL("./mobile.css", import.meta.url)), "utf8");
const bindEvents = app.match(/private bindEvents\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
const reveal = app.match(/private reveal\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";
const setBusy = app.match(/private setBusy\(busy: boolean\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";

describe("Mobile: gate de acciones durante la persistencia", () => {
  it("«Mostrar respuesta» responde aunque haya una escritura en curso", () => {
    expect(isReviewActionBlockedByBusy("reveal", true)).toBe(false);
  });

  it("las acciones que sí escriben siguen bloqueadas mientras persiste", () => {
    for (const action of ["rate", "edit", "undo", "redo", undefined]) {
      expect(isReviewActionBlockedByBusy(action, true)).toBe(true);
    }
  });

  it("la navegación sigue disponible y sin busy no se bloquea nada", () => {
    for (const action of ["menu", "close-sidebar"]) {
      expect(isReviewActionBlockedByBusy(action, true)).toBe(false);
    }
    for (const action of ["rate", "reveal", "edit", undefined]) {
      expect(isReviewActionBlockedByBusy(action, false)).toBe(false);
    }
  });
});

describe("Mobile: cableado del botón «Mostrar respuesta»", () => {
  it("el handler usa el gate compartido en lugar de descartar el tap", () => {
    expect(bindEvents).toContain("if (isReviewActionBlockedByBusy(action, this.busy)) return;");
    expect(bindEvents).toContain('if (action === "reveal") this.reveal();');
    expect(bindEvents).not.toContain('this.busy && action !== "menu"');
  });

  it("reveal no se bloquea por busy ni por undo/redo en vuelo", () => {
    expect(reveal).toContain("this.manager.reveal();");
    expect(reveal).not.toContain("this.busy");
    expect(reveal).not.toContain("this.historyActionInFlight");
  });

  it("setBusy no deshabilita el botón de revelar", () => {
    expect(app).toContain('<button class="mobile-reveal" type="button" data-action="reveal">');
    expect(setBusy).not.toContain("reveal");
    expect(setBusy).not.toContain("mobile-reveal");
  });

  it("setBusy deshabilita las calificaciones que rate() descarta", () => {
    expect(setBusy).toContain("[data-action='rate']");
    expect(setBusy).toContain("button.disabled = busy");
    expect(setBusy).toContain('setAttribute("aria-busy"');
    // También por CSS, porque `render()` puede recrear los botones.
    expect(css).toMatch(
      /\.mobile-review\.is-busy \[data-action="rate"\]\s*\{[^}]*pointer-events:\s*none/m
    );
  });
});
