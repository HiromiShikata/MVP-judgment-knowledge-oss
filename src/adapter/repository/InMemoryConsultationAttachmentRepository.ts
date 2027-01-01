import type { ConsultationAttachment } from "../../domain/entity/ConsultationAttachment.js";
import type { ConsultationAttachmentRepository } from "../../domain/usecase/adapter-interface/repository/ConsultationAttachmentRepository.js";
export class InMemoryConsultationAttachmentRepository
  implements ConsultationAttachmentRepository
{
  constructor(private readonly values: ConsultationAttachment[] = []) {}
  async save(value: ConsultationAttachment) {
    this.values.push(value);
  }
  async findById(tenantId: string, id: string) {
    return (
      this.values.find(
        (value) => value.tenantId === tenantId && value.id === id,
      ) ?? null
    );
  }
  async listByTenant(tenantId: string) {
    return this.values.filter((value) => value.tenantId === tenantId);
  }
  async listByConsultation(tenantId: string, consultationId: string) {
    return this.values.filter(
      (value) =>
        value.tenantId === tenantId && value.consultationId === consultationId,
    );
  }
  async listByJudgmentCase(tenantId: string, judgmentCaseId: string) {
    return this.values.filter(
      (value) =>
        value.tenantId === tenantId && value.judgmentCaseId === judgmentCaseId,
    );
  }
  async listByJudgmentCases(tenantId: string, judgmentCaseIds: string[]) {
    return this.values.filter(
      (value) =>
        value.tenantId === tenantId &&
        value.judgmentCaseId !== null &&
        judgmentCaseIds.includes(value.judgmentCaseId),
    );
  }
  async setJudgmentCase(
    tenantId: string,
    consultationId: string,
    judgmentCaseId: string,
  ) {
    for (const value of this.values)
      if (
        value.tenantId === tenantId &&
        value.consultationId === consultationId
      )
        value.judgmentCaseId = judgmentCaseId;
  }
  async delete(tenantId: string, id: string) {
    const index = this.values.findIndex(
      (value) => value.tenantId === tenantId && value.id === id,
    );
    if (index >= 0) this.values.splice(index, 1);
  }
}
