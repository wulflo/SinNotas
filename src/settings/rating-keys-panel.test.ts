// @vitest-environment happy-dom
import { beforeAll, describe, expect, it } from "vitest";
import { configureRatingKeysPanel, getRatingKeys, initRatingKeys } from "./rating-keys-panel";

const ids = ["again", "hard", "good", "easy"];

beforeAll(() => {
  localStorage.clear();
  localStorage.setItem("sinnotas-flashcard-key-again", "a");
  localStorage.setItem("sinnotas-flashcard-key-hard", "s");
  localStorage.setItem("sinnotas-flashcard-key-good", "d");
  localStorage.setItem("sinnotas-flashcard-key-easy", "f");
  document.body.innerHTML = ids
    .map((id) => `<select id="flashcard-key-${id}"></select>`)
    .join("");
  configureRatingKeysPanel();
  initRatingKeys();
});

const select = (index: number): HTMLSelectElement =>
  document.getElementById(`flashcard-key-${ids[index]}`) as HTMLSelectElement;

describe("teclas de calificación", () => {
  it("rellena las opciones con una tecla por valor", () => {
    expect(select(0).options.length).toBeGreaterThan(30);
    expect(select(0).options[0].textContent).toBe("1");
  });

  it("restaura las teclas guardadas", () => {
    expect(getRatingKeys()).toEqual(["a", "s", "d", "f"]);
  });

  it("persiste el cambio y desambigua duplicados", () => {
    select(1).value = "a";
    select(1).dispatchEvent(new Event("change"));
    const keys = getRatingKeys();
    expect(new Set(keys).size).toBe(4);
    expect(localStorage.getItem("sinnotas-flashcard-key-hard")).toBe(keys[1]);
  });
});
