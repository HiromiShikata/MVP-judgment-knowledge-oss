export type NamedRecord = { id: string; name: string };
export type DeciderRecord = {
  id: string;
  organizationId: string;
  name: string;
  organizationName: string;
};
export type JudgmentCaseRecord = {
  id: string;
  situation: string;
  decision: string;
  reason: string;
  quote: string;
  pdfPage: number | null;
  decidedOn: string | null;
  printedPage: number | null;
  criteria: (NamedRecord | string)[];
  deciders: (DeciderRecord | string)[];
  document: { title: string; url: string; page: number | null };
};
export type ConsultationRecord = {
  id: string;
  situation: string;
  rankedCaseIds: string[];
};

export interface JudgmentCaseRepository {
  listJudgmentCases(tenantId: string): Promise<JudgmentCaseRecord[]>;
  findJudgmentCaseById(
    tenantId: string,
    id: string,
  ): Promise<JudgmentCaseRecord | null>;
  listOrganizations(tenantId: string): Promise<NamedRecord[]>;
  listJudgmentCriteria(tenantId: string): Promise<NamedRecord[]>;
  saveConsultationAnswer(
    tenantId: string,
    consultation: ConsultationRecord,
  ): Promise<void>;
}
