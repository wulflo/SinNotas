// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import type { BlockNode } from "../types";
import {
  BUILTIN_CALLOUTS,
  CALLOUT_ICONS,
  CALLOUT_STORAGE_KEY,
  allCallouts,
  calloutIdFromName,
  createCallout,
  deleteCustomCallout,
  parseCalloutProperties,
  readCustomCallouts,
  setCalloutOnBlock,
} from "./callouts";

function block(content: string): BlockNode {
  return { id: "b1", type: "text", content, children: [] };
}

beforeEach(() => localStorage.clear());

describe("callouts", () => {
  it("los integrados tienen id único, icono existente y color válido", () => {
    const ids = BUILTIN_CALLOUTS.map((callout) => callout.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const callout of BUILTIN_CALLOUTS) {
      expect(CALLOUT_ICONS.some((icon) => icon.id === callout.icon)).toBe(true);
      expect(callout.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("parsea las propiedades del bloque y cae al registro si faltan", () => {
    expect(
      parseCalloutProperties([
        "callout:: idea",
        "callout-title:: Mi idea",
        "callout-icon:: spark",
        "callout-color:: #123456",
      ])
    ).toEqual({ id: "idea", title: "Mi idea", icon: "spark", color: "#123456" });
    const fallback = parseCalloutProperties(["callout:: tip"]);
    expect(fallback?.title).toBe("Consejo");
    expect(fallback?.icon).toBe("tip");
    expect(parseCalloutProperties(["otra:: cosa"])).toBeNull();
  });

  it("aplica y reemplaza el callout conservando texto y otras propiedades", () => {
    const node = block("Hola\ncallout:: note\ncallout-title:: Viejo\ncard-s:: 2");
    setCalloutOnBlock(node, {
      id: "idea",
      title: "Idea",
      icon: "spark",
      color: "#eab308",
    });
    expect(node.content).toContain("Hola");
    expect(node.content).toContain("card-s:: 2");
    expect(node.content).toContain("callout:: idea");
    expect(node.content).not.toContain("callout:: note");

    setCalloutOnBlock(node, null);
    expect(node.content).not.toContain("callout::");
    expect(node.content).toContain("Hola");
    expect(node.content).toContain("card-s:: 2");
  });

  it("crea callouts personalizados persistentes con id único", () => {
    const first = createCallout({ name: "Mi tipo", icon: "star", color: "#ec4899" });
    const second = createCallout({ name: "Mi tipo", icon: "fire", color: "#ef4444" });
    expect(first?.id).toBe("mi-tipo");
    expect(second?.id).toBe("mi-tipo-2");
    expect(readCustomCallouts()).toHaveLength(2);
    expect(allCallouts().some((callout) => callout.id === "mi-tipo-2")).toBe(true);
    expect(createCallout({ name: "  ", icon: "star", color: "#ec4899" })).toBeNull();
  });

  it("sanea lo guardado y desambigua ids", () => {
    localStorage.setItem(
      CALLOUT_STORAGE_KEY,
      JSON.stringify([{ id: "x", name: "X", icon: "no-existe", color: "rojo" }])
    );
    const [custom] = readCustomCallouts();
    expect(custom.icon).toBe("note");
    expect(custom.color).toBe("#3b82f6");
    expect(calloutIdFromName("X")).toBe("x-2");
  });

  it("elimina solo los callouts creados por el usuario", () => {
    const custom = createCallout({ name: "Borrable", icon: "star", color: "#ec4899" })!;
    expect(deleteCustomCallout("note")).toBe(false);
    expect(deleteCustomCallout(custom.id)).toBe(true);
    expect(allCallouts().some((callout) => callout.id === custom.id)).toBe(false);
    expect(deleteCustomCallout(custom.id)).toBe(false);
  });
});
