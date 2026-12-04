import { BlockNode, PageData } from "../types";

function plainTextBlocks(blocks: BlockNode[], depth = 0): string[] {
  return blocks.flatMap((block) => {
    const content = block.type === "image"
      ? [block.imageAlt || block.content.split(/\r?\n/, 1)[0], ...block.content.split(/\r?\n/).slice(1)].join("\n")
      : block.content;
    const plainContent = content
      .replace(/(?:^|\n)[\w-]+::[^\n]*/g, "")
      .replace(/(^|\s)#[\p{L}\p{N}_-]+/gu, "$1")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, "$2$1")
      .replace(/\{\{(?:c\d+::|cloze\s+)?(.*?)\}\}/gi, "$1")
      .replace(/\*\*(.*?)\*\*|__(.*?)__/g, "$1$2")
      .replace(/\*(.*?)\*|_(.*?)_/g, "$1$2")
      .replace(/~~(.*?)~~|==(.*?)==/g, "$1$2")
      .trim();
    return [
      ...(plainContent ? [`${"  ".repeat(depth)}${plainContent}`] : []),
      ...plainTextBlocks(block.children, depth + 1),
    ];
  });
}

/** Texto plano de una nota (la única exportación que sigue viva, en el editor). */
export function serializePageAsPlainText(page: PageData): string {
  return `${page.title}\n${"=".repeat(page.title.length)}\n\n${plainTextBlocks(page.blocks).join("\n")}\n`;
}
