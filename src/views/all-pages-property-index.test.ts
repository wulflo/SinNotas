import { describe, expect, it } from "vitest";
import type { PageData } from "../types";
import type { VaultVersionView } from "../store/vault";
import { AllPagesPropertyIndex } from "./all-pages-property-index";

const page = (id: string, frontmatter: string[]): PageData => ({
  id,
  title: id,
  path: `${id}.md`,
  blocks: [],
  frontmatter,
});

describe("AllPagesPropertyIndex", () => {
  it(" solo reindexa la nota cuyo epoch cambió", () => {
    const first = page("a", ["status: active", "owner: Ana"]);
    const second = page("b", ["status: paused"]);
    const versions = new Map([["a", 1], ["b", 1]]);
    const view: VaultVersionView = {
      getStructural: () => 1,
      getPageVersion: (item) => versions.get(item.id) ?? 0,
    };
    const index = new AllPagesPropertyIndex();

    expect(index.update([first, second], view)).toEqual(["owner", "status"]);

    // Sin cambio de epoch no se reparsea: el index sigue sirviendo la caché.
    first.frontmatter = ["status: active", "owner: Ana", "fantasma: valor"];
    expect(index.update([first, second], view)).toEqual(["owner", "status"]);

    versions.set("a", 2);
    expect(index.update([first, second], view)).toEqual(["fantasma", "owner", "status"]);
  });

  it("reconstruye todo cuando cambia la estructura y olvida notas borradas", () => {
    let structural = 1;
    const view: VaultVersionView = {
      getStructural: () => structural,
      getPageVersion: () => 1,
    };
    const index = new AllPagesPropertyIndex();
    expect(index.update([page("a", ["status: active"])], view)).toEqual(["status"]);

    structural = 2;
    expect(index.update([page("b", ["owner: Ana"])], view)).toEqual(["owner"]);
  });
});
