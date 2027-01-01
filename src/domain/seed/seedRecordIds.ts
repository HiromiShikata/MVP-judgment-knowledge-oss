import type { SeedJudgmentCaseFile } from "./SeedJudgmentCaseFile.js";

export const seedCaseId = (index: number): string => `case-${index + 1}`;

export const seedDeciderId = (index: number): string => `decider-${index + 1}`;

export const seedCriterionId = (tenantId: string, name: string): string =>
  `criterion-${tenantId}-${name}`;

export const seedDocumentId = (ordinal: number): string =>
  `document-${ordinal}`;

export const provisionOrganizationId = (
  tenantId: string,
  name: string,
): string => `org-${tenantId}-${name}`;

export type SeedRecordIds = {
  judgmentCaseIds: string[];
  deciderIds: string[];
  criterionIds: string[];
  documentIds: string[];
  organizationIds: string[];
};

export const seedRecordIds = (
  tenantId: string,
  seedJudgmentCases: SeedJudgmentCaseFile[],
  provisionOrganizationName?: string,
): SeedRecordIds => {
  const criterionIds = new Set<string>();
  const organizationIds = new Set<string>();
  const documentIdsByUrl = new Map<string, string>();
  for (const item of seedJudgmentCases) {
    organizationIds.add(provisionOrganizationId(tenantId, item.organization));
    for (const name of item.criteria)
      criterionIds.add(seedCriterionId(tenantId, name));
    if (!documentIdsByUrl.has(item.sourceUrl))
      documentIdsByUrl.set(
        item.sourceUrl,
        seedDocumentId(documentIdsByUrl.size + 1),
      );
  }
  if (provisionOrganizationName !== undefined)
    organizationIds.add(
      provisionOrganizationId(tenantId, provisionOrganizationName),
    );
  const recordIds = {
    judgmentCaseIds: seedJudgmentCases.map((_, index) => seedCaseId(index)),
    deciderIds: seedJudgmentCases.map((_, index) => seedDeciderId(index)),
    criterionIds: [...criterionIds],
    documentIds: [...documentIdsByUrl.values()],
  };
  Object.defineProperty(recordIds, "organizationIds", {
    value: [...organizationIds],
  });
  return recordIds as SeedRecordIds;
};
