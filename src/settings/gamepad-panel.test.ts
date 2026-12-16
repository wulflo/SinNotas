// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest";
import { configureGamepadPanel, type GamepadPanelHost } from "./gamepad-panel";

const host = {
  isFlashcardsView: vi.fn(() => false),
  isExplorerActive: vi.fn(() => false),
  isAnswerRevealed: vi.fn(() => false),
  revealAnswer: vi.fn(),
  toggleFocusMode: vi.fn(),
  undoReview: vi.fn(),
  redoReview: vi.fn(),
  applyRating: vi.fn(),
  findScrollableAncestor: vi.fn(() => null),
};

const PROFILE_KEY = "sinnotas-gamepad-profile-v1";

beforeAll(() => {
  Object.defineProperty(navigator, "getGamepads", { value: () => [], configurable: true });
  document.body.innerHTML = `
    <input type="checkbox" id="gamepad-enabled-checkbox" />
    <span id="gamepad-status-indicator"></span>
    <select id="gamepad-controller-type"></select>
    <button id="btn-gamepad-detect"></button>
    <select id="gamepad-btn-again"></select>
    <select id="gamepad-btn-hard"></select>
    <select id="gamepad-btn-good"></select>
    <select id="gamepad-btn-easy"></select>
    <select id="gamepad-btn-show-answer"></select>
    <select id="gamepad-btn-focus-mode"></select>
    <select id="gamepad-btn-undo-review"></select>
    <select id="gamepad-btn-redo-review"></select>
  `;
  configureGamepadPanel(host as unknown as GamepadPanelHost);
});

const select = (id: string): HTMLSelectElement => document.getElementById(id) as HTMLSelectElement;

describe("sección Gamepad", () => {
  it("rellena el tipo de mando y los selects de mapeo", () => {
    expect(select("gamepad-controller-type").options.length).toBeGreaterThan(1);
    expect(select("gamepad-btn-again").options[0].textContent).toBe("No asignado");
    expect(select("gamepad-btn-again").options.length).toBeGreaterThan(1);
  });

  it("persiste el mapeo elegido en el perfil", () => {
    const again = select("gamepad-btn-again");
    again.value = "1";
    again.dispatchEvent(new Event("change"));
    const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    expect(profile.bindings.again).toBe(1);
  });

  it("persiste el tipo de mando en el perfil", () => {
    const type = select("gamepad-controller-type");
    type.value = type.options[1].value;
    type.dispatchEvent(new Event("change"));
    const profile = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    expect(profile.controllerType).toBe(type.value);
  });

  it("el estado del mando refleja si está activado", () => {
    const checkbox = document.getElementById("gamepad-enabled-checkbox") as HTMLInputElement;
    expect(document.getElementById("gamepad-status-indicator")?.textContent).toContain("Mando desactivado");
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change"));
    expect(document.getElementById("gamepad-status-indicator")?.textContent).toContain("Mando no detectado");
  });
});
