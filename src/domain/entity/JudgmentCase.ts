export type JudgmentCaseDecider = {
  id: string;
  name: string;
  organizationId: string;
};

export type JudgmentCase = {
  id: string;
  tenantId: string;
  situation: string;
  decision: string;
  reason: string;
  quote: string;
  documentId: string | null;
  page: number | null;
  decidedOn: string | null;
  criteriaIds: string[];
  deciders: JudgmentCaseDecider[];
  status: "extracted" | "review";
};
