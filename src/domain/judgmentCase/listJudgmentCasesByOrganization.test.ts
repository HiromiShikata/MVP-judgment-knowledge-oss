import { describe, expect, it } from "vitest";
import type { JudgmentCaseRecord } from "./JudgmentCaseRepository.js";
import { listJudgmentCasesByOrganization } from "./listJudgmentCasesByOrganization.js";

const judgmentCases = [
  {
    id: "case-1",
    deciders: [{ id: "decider-1", organizationId: "org-a", name: "A" }],
  },
  {
    id: "case-2",
    deciders: [{ id: "decider-2", organizationId: "org-b", name: "B" }],
  },
  {
    id: "case-3",
    deciders: [
      { id: "decider-3", organizationId: "org-a", name: "C" },
      { id: "decider-4", organizationId: "org-b", name: "D" },
    ],
  },
] as unknown as JudgmentCaseRecord[];

describe("listJudgmentCasesByOrganization", () => {
  it("handles every organization filter case", () => {
    const testCases = [
      {
        name: "returns all cases without an organization filter",
        organizationId: undefined,
        expectedIds: ["case-1", "case-2", "case-3"],
      },
      {
        name: "filters by a matching organization",
        organizationId: "org-a",
        expectedIds: ["case-1", "case-3"],
      },
      {
        name: "returns an empty list when no organization matches",
        organizationId: "org-missing",
        expectedIds: [],
      },
    ];

    for (const { organizationId, expectedIds } of testCases) {
      expect(
        listJudgmentCasesByOrganization(judgmentCases, organizationId).map(
          ({ id }) => id,
        ),
      ).toEqual(expectedIds);
    }
  });
});
