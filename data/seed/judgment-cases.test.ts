import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("judgment case source quotes", () => {
  it("keeps the two corrected source pull request quotes", () => {
    const cases = JSON.parse(
      readFileSync("data/seed/judgment-cases.json", "utf8"),
    ) as { quote: string }[];
    expect(cases[13]?.quote).toMatch(/while an install is already running\.$/);
    expect(cases[13]?.quote).not.toContain(
      ", so one resume starts one install",
    );
    expect(cases[23]?.quote).toBe(
      "Every button reports its result: permission status, saved settings, update check progress, and why voice input could not start.",
    );
  });

  it("keeps every organization equal to the repository in its source URL", () => {
    const cases = JSON.parse(
      readFileSync("data/seed/judgment-cases.json", "utf8"),
    ) as { organization: string; sourceUrl: string }[];
    for (const judgmentCase of cases) {
      const repository = new URL(judgmentCase.sourceUrl).pathname
        .split("/")
        .filter(Boolean)
        .slice(1, 2)
        .join("/");
      expect(judgmentCase.organization).toBe(repository);
    }
  });
});
