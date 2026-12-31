import type { Consultation } from "../../domain/entity/Consultation.js";
import type { User } from "../../domain/entity/User.js";
import type {
  ConsultationListInput,
  ConsultationRepository,
} from "../../domain/usecase/adapter-interface/repository/ConsultationRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
export class InMemoryConsultationRepository implements ConsultationRepository {
  constructor(
    private readonly consultations: Consultation[] = [],
    private readonly users: readonly User[] = [],
  ) {}
  async findConsultationById(tenantId: string, id: string) {
    return (
      this.consultations.find(
        (item) => item.tenantId === tenantId && item.id === id,
      ) ?? null
    );
  }
  async listConsultations(
    input: ConsultationListInput,
  ): Promise<RepositoryPage<Consultation>> {
    const items = this.consultations
      .filter(
        (item) =>
          item.tenantId === input.tenantId &&
          (!input.organizationScope
            ? item.askerId === input.askerId
            : item.askerId === input.askerId ||
              input.viewableOrganizationIds === null ||
              (
                this.users.find((user) => user.id === item.askerId)
                  ?.organizationIds ?? []
              ).some((organizationId) =>
                input.viewableOrganizationIds?.includes(organizationId),
              )) &&
          (input.status === null ||
            (input.status === "recorded") ===
              (item.recordedJudgment !== null)) &&
          (!input.query || item.situation.includes(input.query)),
      )
      .sort(
        (a, b) =>
          Number(Boolean(a.recordedJudgment)) -
            Number(Boolean(b.recordedJudgment)) ||
          b.createdAt.localeCompare(a.createdAt),
      );
    return {
      items: items.slice(input.offset, input.offset + input.limit),
      total: items.length,
    };
  }
  async saveConsultation(consultation: Consultation) {
    this.consultations.push(consultation);
  }
  async updateConsultation(consultation: Consultation) {
    const index = this.consultations.findIndex(
      (item) =>
        item.id === consultation.id && item.tenantId === consultation.tenantId,
    );
    if (index < 0) throw new Error("Consultation not found");
    this.consultations[index] = consultation;
  }
}
