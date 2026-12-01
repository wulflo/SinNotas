import { describe, expect, it } from "vitest";
import {
  getWebAttachmentUrl,
  isWebAttachmentSource,
  saveWebAttachment,
} from "./web-attachments";

describe("web attachments", () => {
  it("guarda la imagen en assets/, igual que en escritorio", async () => {
    const file = new File([new Uint8Array([1, 2, 3])], "foto.png", { type: "image/png" });
    const path = await saveWebAttachment(file, "png");
    expect(path).toMatch(/^assets\/img_.+\.png$/);
    expect(path).not.toContain("base64");
    expect(isWebAttachmentSource(path)).toBe(true);
    expect(await getWebAttachmentUrl(path)).toMatch(/^blob:/);
  });

  it("no reconoce attachments/ como ruta de imagen del vault", () => {
    expect(isWebAttachmentSource("attachments/img_antigua.png")).toBe(false);
  });

  it("no trata una ruta cualquiera como attachment web", async () => {
    expect(isWebAttachmentSource("foto.png")).toBe(false);
    expect(await getWebAttachmentUrl("foto.png")).toBeNull();
  });
});
