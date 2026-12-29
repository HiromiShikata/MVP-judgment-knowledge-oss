export type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

export const parseMarkdownBlocks = (markdown: string): MarkdownBlock[] => {
  const blocks: MarkdownBlock[] = [];
  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
    const item = trimmed.match(/^[-*]\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (trimmed === "") continue;
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, text: heading[2] });
    } else if (item) {
      if (last?.kind === "list") last.items.push(item[1]);
      else blocks.push({ kind: "list", items: [item[1]] });
    } else if (last?.kind === "paragraph") {
      last.text = `${last.text}\n${trimmed}`;
    } else {
      blocks.push({ kind: "paragraph", text: trimmed });
    }
  }
  return blocks;
};
