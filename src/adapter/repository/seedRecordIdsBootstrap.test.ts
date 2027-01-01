import { describe, expect, it } from "vitest";
import type { SeedJudgmentCaseFile } from "../../domain/seed/SeedJudgmentCaseFile.js";
import { seedRecordIds } from "../../domain/seed/seedRecordIds.js";
import { bootstrapTenant } from "../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "./createInMemoryDependencies.js";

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

describe("seedRecordIds bootstrap", () => {
  it("matches the ids saved by bootstrapTenant", async () => {
    const tenantId = "tenant-a";
    const dependencies = createInMemoryDependencies();
    await bootstrapTenant(dependencies, {
      tenantId,
      tenantName: "Tenant A",
      loginMethods: ["password"],
      superAdmin: {
        email: "admin@example.test",
        name: "Admin",
        password: "test-password-123",
      },
      seedJudgmentCases,
    });

    const ids = seedRecordIds(tenantId, seedJudgmentCases);
    const cases = (
      await dependencies.judgmentCaseRepository.listJudgmentCases({
        tenantId,
        viewableOrganizationIds: null,
        organizationId: null,
        criterionId: null,
        documentId: null,
        query: "",
        limit: 100,
        offset: 0,
      })
    ).items;
    const criteria =
      await dependencies.judgmentCriterionRepository.listJudgmentCriteria({
        tenantId,
        query: "",
        viewableOrganizationIds: null,
        limit: 100,
        offset: 0,
      });
    const documents = await dependencies.documentRepository.listDocuments({
      tenantId,
      status: null,
      query: "",
      limit: 100,
      offset: 0,
    });

    expect(cases.map(({ id }) => id)).toEqual(ids.judgmentCaseIds);
    expect(
      cases.flatMap(({ deciders }) => deciders.map(({ id }) => id)),
    ).toEqual(ids.deciderIds);
    expect(criteria.items.map(({ id }) => id)).toEqual(ids.criterionIds);
    expect(documents.items.map(({ id }) => id)).toEqual(ids.documentIds);
  });
});
