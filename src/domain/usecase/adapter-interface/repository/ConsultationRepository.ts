import type { Consultation } from "../../../entity/Consultation.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export type ConsultationListInput = {
  tenantId: string;
  askerId: string;
  viewableOrganizationIds: string[] | null;
  organizationScope: boolean;
  status: "recorded" | "unrecorded" | null;
  query: string;
  limit: number;
  offset: number;
};
export interface ConsultationRepository {
  findConsultationById(
    tenantId: string,
    id: string,
  ): Promise<Consultation | null>;
  listConsultations(
    input: ConsultationListInput,
  ): Promise<RepositoryPage<Consultation>>;
  saveConsultation(consultation: Consultation): Promise<void>;
  updateConsultation(consultation: Consultation): Promise<void>;
}
