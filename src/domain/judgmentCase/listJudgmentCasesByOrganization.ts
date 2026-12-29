import type { JudgmentCaseRecord } from "./JudgmentCaseRepository.js";
export const listJudgmentCasesByOrganization = (
  cases: readonly JudgmentCaseRecord[],
  organizationId?: string,
): JudgmentCaseRecord[] =>
  organizationId === undefined
    ? [...cases]
    : cases.filter((item) =>
        item.deciders.some(
          (decider) =>
            typeof decider !== "string" &&
            decider.organizationId === organizationId,
        ),
      );
