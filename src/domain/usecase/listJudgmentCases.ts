import type { JudgmentCaseRepository } from "./adapter-interface/repository/JudgmentCaseRepository.js";
export const listJudgmentCases = (
  repository: JudgmentCaseRepository,
  input: Parameters<JudgmentCaseRepository["listJudgmentCases"]>[0],
) => repository.listJudgmentCases(input);
