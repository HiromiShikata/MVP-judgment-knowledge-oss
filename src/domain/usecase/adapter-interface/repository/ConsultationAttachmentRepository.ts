import type { ConsultationAttachment } from "../../../entity/ConsultationAttachment.js";

export interface ConsultationAttachmentRepository {
  save(attachment: ConsultationAttachment): Promise<void>;
  findById(
    tenantId: string,
    id: string,
  ): Promise<ConsultationAttachment | null>;
  listByTenant(tenantId: string): Promise<ConsultationAttachment[]>;
  listByConsultation(
    tenantId: string,
    consultationId: string,
  ): Promise<ConsultationAttachment[]>;
  listByJudgmentCase(
    tenantId: string,
    judgmentCaseId: string,
  ): Promise<ConsultationAttachment[]>;
  listByJudgmentCases(
    tenantId: string,
    judgmentCaseIds: string[],
  ): Promise<ConsultationAttachment[]>;
  setJudgmentCase(
    tenantId: string,
    consultationId: string,
    judgmentCaseId: string,
  ): Promise<void>;
  delete(tenantId: string, id: string): Promise<void>;
}
