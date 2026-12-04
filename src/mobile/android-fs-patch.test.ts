import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const patch = readFileSync(
  fileURLToPath(new URL("../../scripts/patch-android-documentfile.mjs", import.meta.url)),
  "utf8"
);
const packageJson = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../package.json", import.meta.url)), "utf8")
) as { scripts: Record<string, string> };

describe("parche Android de tauri-plugin-android-fs", () => {
  it("añade la dependencia documentfile que usa el plugin al borrar en SAF", () => {
    expect(patch).toContain("androidx.documentfile:documentfile:1.0.1");
    expect(patch).toContain("Failed resolution of: Landroidx/documentfile/provider/DocumentFile;");
  });

  it("se aplica junto al parche de safe area en android:patch", () => {
    expect(packageJson.scripts["android:patch"]).toContain("patch-android-safe-area.mjs");
    expect(packageJson.scripts["android:patch"]).toContain("patch-android-documentfile.mjs");
  });
});
