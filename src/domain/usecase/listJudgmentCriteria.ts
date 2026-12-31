import type { JudgmentCriterionRepository } from "./adapter-interface/repository/JudgmentCriterionRepository.js";
export const listJudgmentCriteria = (
  repository: JudgmentCriterionRepository,
  input: Parameters<JudgmentCriterionRepository["listJudgmentCriteria"]>[0],
) => repository.listJudgmentCriteria(input);
