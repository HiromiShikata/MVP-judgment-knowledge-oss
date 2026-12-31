import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("recorded consultation demo artifacts", () => {
  it("includes the recorded question, measurements, image, and answer", () => {
    for (const fileName of [
      "question.txt",
      "build-minutes-before.csv",
      "build-minutes-before.png",
      "recorded-answer.json",
    ])
      expect(existsSync(`data/demo/${fileName}`)).toBe(true);
    expect(readFileSync("data/demo/question.txt", "utf8").trim()).not.toBe("");
    expect(
      readFileSync("data/demo/build-minutes-before.csv", "utf8"),
    ).toContain("push のビルド時間(分)");
    expect(
      JSON.parse(readFileSync("data/demo/recorded-answer.json", "utf8")),
    ).toMatchObject({
      matches: expect.any(Array),
    });
  });
});
