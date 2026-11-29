import { describe, expect, it } from "vitest";
import {
  getWebAttachmentUrl,
  isWebAttachmentSource,
  saveWebAttachment,
} from "./web-attachments";

describe("web attachments", () => {
  it("guarda la imagen con una ruta virtual, no data:", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "foto.png", { type: "image/png" });
    const path = await saveWebAttachment(file, "png");
    expect(path).toMatch(/^attachments\/img_.+\.png$/);
    expect(path).not.toContain("base64");
    expect(isWebAttachmentSource(path)).toBe(true);
    expect(await getWebAttachmentUrl(path)).toMatch(/^blob:/);
  });

  it("no trata una ruta del vault como attachment web", async () => {
    expect(isWebAttachmentSource("assets/foto.png")).toBe(false);
    expect(await getWebAttachmentUrl("assets/foto.png")).toBeNull();
  });
});
