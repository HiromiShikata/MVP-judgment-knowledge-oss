import type { JudgmentCriterion } from "../../../entity/JudgmentCriterion.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export type JudgmentCriterionListInput = {
  tenantId: string;
  viewableOrganizationIds: string[] | null;
  query: string;
  limit: number;
  offset: number;
};

export type JudgmentCriterionSummary = JudgmentCriterion & {
  judgmentCaseCount: number;
  organizationNames: string[];
};

export interface JudgmentCriterionRepository {
  findJudgmentCriterionById(
    tenantId: string,
    id: string,
  ): Promise<JudgmentCriterion | null>;
  findJudgmentCriterionByName(
    tenantId: string,
    name: string,
  ): Promise<JudgmentCriterion | null>;
  listJudgmentCriteria(
    input: JudgmentCriterionListInput,
  ): Promise<RepositoryPage<JudgmentCriterionSummary>>;
  saveJudgmentCriterion(criterion: JudgmentCriterion): Promise<void>;
}
