import { describe, expect, it } from "vitest";

import {
  extractionInstruction,
  extractionResponseKey,
  matchingSystemInstruction,
  workersAiMatchingAddition,
} from "./sharedJudgmentInstructions";

describe("extraction instructions", () => {
  it("exports the extraction response key", () => {
    expect(extractionResponseKey).toBe("cases");
  });

  it("matches the verified extraction instruction", () => {
    expect(extractionInstruction).toBe(
      `判断事例を次の JSON 形式だけで抽出してください。JSON 形式: {"${extractionResponseKey}":[{"situation":"状況","decision":"判断","reason":"理由","page":1,"quote":"資料中の連続した原文","criteria":["判断軸"],"deciders":[{"name":"判断者名","organization":"組織名"}]}]}。situation、decision、reason、quote は文字列、page は正の整数、criteria と deciders は配列にしてください。資料に書かれていない reason は空文字、判断軸や判断者は空配列にし、決して推測しないでください。quote は資料から短い連続した原文を一字一句コピーしてください。`,
    );
  });

  it("names the extraction response key in the JSON shape", () => {
    expect(extractionInstruction).toContain('{"cases":');
    expect(extractionInstruction).toContain(`"${extractionResponseKey}"`);
  });
});

describe("matching instructions", () => {
  it("limits the unstated consultation facts instruction to Workers AI", () => {
    const phrase = "書かれていない事実を相談側の状況として断定しないでください";
    expect.soft(workersAiMatchingAddition).toContain(phrase);
    expect(matchingSystemInstruction).not.toContain(phrase);
  });
});
