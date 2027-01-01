export type MarkdownBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

export const withoutLeadingTitle = (
  blocks: MarkdownBlock[],
  title: string,
): MarkdownBlock[] => {
  const [first, ...rest] = blocks;
  return first?.kind === "heading" && first.level === 1 && first.text === title
    ? rest
    : blocks;
};

export const parseMarkdownBlocks = (markdown: string): MarkdownBlock[] => {
  const blocks: MarkdownBlock[] = [];
  let inParagraph = false;
  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "") {
      inParagraph = false;
      continue;
    }
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
    const item = trimmed.match(/^[-*]\s+(.*)$/);
    const last = blocks[blocks.length - 1];
    if (heading) {
      const level = heading[1].length as 1 | 2 | 3;
      blocks.push({ kind: "heading", level, text: heading[2] });
      inParagraph = false;
    } else if (item) {
      if (last?.kind === "list") last.items.push(item[1]);
      else blocks.push({ kind: "list", items: [item[1]] });
      inParagraph = false;
    } else if (inParagraph && last?.kind === "paragraph") {
      last.text = `${last.text}\n${trimmed}`;
    } else {
      blocks.push({ kind: "paragraph", text: trimmed });
      inParagraph = true;
    }
  }
  return blocks;
};
