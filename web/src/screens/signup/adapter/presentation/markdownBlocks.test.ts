import { describe, expect, it } from "vitest";
import { parseMarkdownBlocks, withoutLeadingTitle } from "./markdownBlocks";

describe("withoutLeadingTitle", () => {
  it("drops the first level-1 heading when it is the document title", () => {
    const blocks = parseMarkdownBlocks("# 架空規約\n\n## 第1条（目的）\n本文");

    expect(withoutLeadingTitle(blocks, "架空規約")).toEqual([
      { kind: "heading", level: 2, text: "第1条（目的）" },
      { kind: "paragraph", text: "本文" },
    ]);
  });

  it("keeps the first heading when it is not the document title", () => {
    const blocks = parseMarkdownBlocks("# 別の見出し\n本文");

    expect(withoutLeadingTitle(blocks, "架空規約")).toEqual(blocks);
  });

  it("keeps a level-1 heading that is not the first block", () => {
    const blocks = parseMarkdownBlocks("本文\n\n# 架空規約");

    expect(withoutLeadingTitle(blocks, "架空規約")).toEqual(blocks);
  });
});

describe("parseMarkdownBlocks", () => {
  it("keeps the line breaks inside one paragraph", () => {
    expect(parseMarkdownBlocks("1. 一行目\n二行目")).toEqual([
      { kind: "paragraph", text: "1. 一行目\n二行目" },
    ]);
  });

  it("separates paragraphs at a blank line", () => {
    expect(parseMarkdownBlocks("1. 第一項\n\n2. 第二項")).toEqual([
      { kind: "paragraph", text: "1. 第一項" },
      { kind: "paragraph", text: "2. 第二項" },
    ]);
  });
});
