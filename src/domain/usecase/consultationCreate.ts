import type { Consultation } from "../entity/Consultation.js";
import type { ConsultationMatchingPort } from "./adapter-interface/ports.js";
import type { ConsultationRepository } from "./adapter-interface/repository/ConsultationRepository.js";
import type { JudgmentCaseRepository } from "./adapter-interface/repository/JudgmentCaseRepository.js";
export const consultationCreate = async (
  repository: ConsultationRepository,
  cases: JudgmentCaseRepository,
  matching: ConsultationMatchingPort,
  input: {
    tenantId: string;
    askerId: string;
    situation: string;
    organizationId: string | null;
    viewableOrganizationIds: string[] | null;
  },
): Promise<Consultation> => {
  if (input.situation.trim().length === 0)
    throw new Error("situation is required");
  const page = await cases.listJudgmentCases({
    tenantId: input.tenantId,
    viewableOrganizationIds: input.viewableOrganizationIds,
    organizationId: input.organizationId,
    criterionId: null,
    documentId: null,
    query: "",
    limit: Number.MAX_SAFE_INTEGER,
    offset: 0,
  });
  const ids = await matching.rankJudgmentCases({
    situation: input.situation,
    candidates: page.items.map((item) => ({
      id: item.id,
      situation: item.situation,
      decision: item.decision,
      reason: item.reason,
    })),
    limit: 5,
  });
  const consultation: Consultation = {
    id: `consultation-${crypto.randomUUID()}`,
    tenantId: input.tenantId,
    askerId: input.askerId,
    situation: input.situation,
    caseIds: ids
      .filter((id) => page.items.some((item) => item.id === id))
      .slice(0, 5),
    recordedJudgment: null,
    createdAt: new Date().toISOString(),
  };
  await repository.saveConsultation(consultation);
  return consultation;
};
