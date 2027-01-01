import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UsageLimitMeter } from "./UsageLimitMeter";

describe("usage limit count", () => {
  it("shows the used and limit counts with a thousands separator", () => {
    const cases: { used: number; limit: number; expected: string }[] = [
      { used: 50, limit: 50, expected: "50 / 50" },
      { used: 1200, limit: 2000, expected: "1,200 / 2,000" },
      { used: 2000, limit: 2000, expected: "2,000 / 2,000" },
    ];
    for (const { used, limit, expected } of cases) {
      const markup = renderToStaticMarkup(
        <UsageLimitMeter
          items={[{ label: "AI への相談", used, limit, unit: "回" }]}
        />,
      );
      expect(markup, expected).toContain(`${expected} 回`);
    }
  });
});
