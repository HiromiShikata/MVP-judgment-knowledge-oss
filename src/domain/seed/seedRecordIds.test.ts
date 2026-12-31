import { describe, expect, it } from "vitest";
import type { SeedJudgmentCaseFile } from "./SeedJudgmentCaseFile.js";
import { provisionOrganizationId, seedRecordIds } from "./seedRecordIds.js";

const seedJudgmentCases: SeedJudgmentCaseFile[] = [
  {
    organization: "Organization A",
    sourceTitle: "Source A",
    sourceUrl: "https://example.test/a",
    date: "2026-01-01",
    situation: "Situation A",
    decision: "Decision A",
    reason: "Reason A",
    criteria: ["shared", "first-only"],
    quote: "Quote A",
  },
  {
    organization: "Organization B",
    sourceTitle: "Source A",
    sourceUrl: "https://example.test/a",
    date: "2026-01-02",
    situation: "Situation B",
    decision: "Decision B",
    reason: "Reason B",
    criteria: ["shared"],
    quote: "Quote B",
  },
  {
    organization: "Organization C",
    sourceTitle: "Source C",
    sourceUrl: "https://example.test/c",
    date: "2026-01-03",
    situation: "Situation C",
    decision: "Decision C",
    reason: "Reason C",
    criteria: ["third-only"],
    quote: "Quote C",
  },
];

describe("seedRecordIds", () => {
  it("derives case, decider, criterion, and distinct source document ids", () => {
    expect(seedRecordIds("tenant-a", seedJudgmentCases)).toEqual({
      judgmentCaseIds: ["case-1", "case-2", "case-3"],
      deciderIds: ["decider-1", "decider-2", "decider-3"],
      criterionIds: [
        "criterion-tenant-a-shared",
        "criterion-tenant-a-first-only",
        "criterion-tenant-a-third-only",
      ],
      documentIds: ["document-1", "document-2"],
    });
  });

  it("includes seed and provisioned organization ids in first-appearance order", () => {
    expect(
      seedRecordIds("tenant-a", seedJudgmentCases, "Test Org").organizationIds,
    ).toEqual([
      "org-tenant-a-Organization A",
      "org-tenant-a-Organization B",
      "org-tenant-a-Organization C",
      provisionOrganizationId("tenant-a", "Test Org"),
    ]);
  });

  it("includes only seed organization ids when no provisioned name is given", () => {
    expect(
      seedRecordIds("tenant-a", seedJudgmentCases).organizationIds,
    ).toEqual([
      "org-tenant-a-Organization A",
      "org-tenant-a-Organization B",
      "org-tenant-a-Organization C",
    ]);
  });
});
