// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { MobileRibbons, type RibbonProgress } from "./ribbons";

function setup(initial: RibbonProgress = { cards: 0, pomodoro: 0 }) {
  const container = document.createElement("div");
  container.innerHTML = '<div data-ribbon-row></div>';
  document.body.appendChild(container);
  const progress = { ...initial };
  const ribbons = new MobileRibbons(container, () => progress);
  return { container, progress, ribbons };
}

describe("MobileRibbons", () => {
  it("construye esferas alternas de Pomodoro y tarjetas", () => {
    const { container, ribbons } = setup();
    ribbons.build();
    const beads = [...container.querySelectorAll<HTMLElement>(".ribbon-bead")];
    expect(beads.length).toBeGreaterThanOrEqual(4);
    expect(beads[0].dataset.kind).toBe("pomodoro");
    expect(beads[1].dataset.kind).toBe("cards");
    expect(beads.map((bead) => bead.dataset.index).slice(0, 4)).toEqual(["0", "0", "1", "1"]);
  });

  it("tiñe cada tipo según su progreso", () => {
    const { container, progress, ribbons } = setup();
    ribbons.build();
    const all = container.querySelectorAll(".ribbon-bead").length;
    progress.cards = 1;
    progress.pomodoro = 1;
    ribbons.update();
    expect(container.querySelectorAll(".ribbon-bead.is-filled").length).toBe(all);

    progress.cards = 0;
    progress.pomodoro = 0;
    ribbons.update();
    expect(container.querySelectorAll(".ribbon-bead.is-filled").length).toBe(0);
  });
});
