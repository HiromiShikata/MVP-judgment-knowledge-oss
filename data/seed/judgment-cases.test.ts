import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("judgment case source quotes", () => {
  it("keeps the two corrected source pull request quotes", () => {
    const cases = JSON.parse(
      readFileSync("data/seed/judgment-cases.json", "utf8"),
    ) as { quote: string; situation: string }[];
    expect(cases[6]?.situation).toContain("push と pull request");
    expect(cases[14]?.situation).toMatch(/^CI の依存取得/);
    expect(cases[13]?.quote).toMatch(/while a sync is already running\.$/);
    expect(cases[13]?.quote).not.toContain(", so one tap starts one sync");
    expect(cases[23]?.quote).toBe(
      "Every button reports its result: saved settings, sync progress, and why recording could not start.",
    );
  });

  it("keeps every fictional source URL aligned with its organization", () => {
    const cases = JSON.parse(
      readFileSync("data/seed/judgment-cases.json", "utf8"),
    ) as { organization: string; sourceUrl: string }[];
    const sourceUrlPrefix = "https://example.com/kakuu-kobo/";
    expect(cases).toHaveLength(24);
    for (const judgmentCase of cases) {
      expect(judgmentCase.sourceUrl).toMatch(new RegExp(`^${sourceUrlPrefix}`));
      const repository = new URL(judgmentCase.sourceUrl).pathname
        .split("/")
        .filter(Boolean)
        .slice(1, 3)
        .slice(-1)
        .join("/");
      expect(judgmentCase.organization).toBe(repository);
    }
  });
});
