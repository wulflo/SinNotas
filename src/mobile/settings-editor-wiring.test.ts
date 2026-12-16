import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const app = readFileSync(fileURLToPath(new URL("./review-app.ts", import.meta.url)), "utf8");
const bindEvents = app.match(/private bindEvents\(\): void \{[\s\S]*?\n  \}/)?.[0] ?? "";

describe("Mobile: despacho de Ajustes en bindEvents", () => {
  it("delega en el controlador y conserva el gate de busy", () => {
    expect(bindEvents).toContain(
      "if (this.settingsEditor().handleSettingsAction(action, target)) return;"
    );
    expect(bindEvents).toContain("if (isReviewActionBlockedByBusy(action, this.busy)) return;");
  });

  it("ya no repite las ramas movidas a settings-editor.ts", () => {
    for (const action of [
      "settings",
      "close-settings",
      "set-theme",
      "set-accent",
      "set-lang",
      "reload-app",
      "check-updates",
      "install-update",
      "refresh",
      "vault",
      "clear-review-log",
      "detect-progress",
      "repair-progress",
      "theme-prev",
      "theme-next",
      "accent-prev",
      "accent-next",
    ]) {
      expect(bindEvents).not.toContain(`action === "${action}"`);
    }
  });
});
