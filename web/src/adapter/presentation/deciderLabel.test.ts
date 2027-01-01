import { describe, expect, it } from "vitest";
import { deciderLabel } from "./deciderLabel";

describe("deciderLabel", () => {
  it("labels the row by what the deciders are shown as", () => {
    const cases: {
      name: string;
      deciders: { name: string; organizationName: string }[];
      expected: string;
    }[] = [
      {
        name: "only organization names",
        deciders: [{ name: "設計部", organizationName: "設計部" }],
        expected: "組織",
      },
      {
        name: "a person with an organization",
        deciders: [{ name: "佐藤 見本", organizationName: "設計部" }],
        expected: "決めた人",
      },
      {
        name: "a mix of organization names and a person",
        deciders: [
          { name: "設計部", organizationName: "設計部" },
          { name: "佐藤 見本", organizationName: "設計部" },
        ],
        expected: "決めた人",
      },
    ];
    for (const testCase of cases) {
      expect(deciderLabel(testCase.deciders), testCase.name).toBe(
        testCase.expected,
      );
    }
  });
});
