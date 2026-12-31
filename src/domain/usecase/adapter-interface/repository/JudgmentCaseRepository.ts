import type { JudgmentCase } from "../../../entity/JudgmentCase.js";
import type { JudgmentCaseRecord } from "../../../judgmentCase/JudgmentCaseRepository.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export type JudgmentCaseListInput = {
  tenantId: string;
  viewableOrganizationIds: string[] | null;
  organizationId: string | null;
  criterionId: string | null;
  documentId: string | null;
  query: string;
  limit: number;
  offset: number;
};

export interface JudgmentCaseRepository {
  findJudgmentCaseById(
    tenantId: string,
    id: string,
    viewableOrganizationIds: string[] | null,
  ): Promise<JudgmentCase | JudgmentCaseRecord | null>;
  listJudgmentCases(
    input: JudgmentCaseListInput,
  ): Promise<RepositoryPage<JudgmentCase>>;
  saveJudgmentCase(judgmentCase: JudgmentCase): Promise<void>;
  updateJudgmentCase(judgmentCase: JudgmentCase): Promise<void>;
  listJudgmentCasesByDocument(
    tenantId: string,
    documentId: string,
  ): Promise<JudgmentCase[]>;
}
