export type RecordedJudgment = {
  judgmentCaseId: string;
  decision: string;
  reason: string;
  organizationId: string;
  decidedOn: string;
  criteria: string[];
  deciders: { id: string; name: string; organizationName: string }[];
};
export type Consultation = {
  id: string;
  tenantId: string;
  askerId: string;
  situation: string;
  matches: { judgmentCaseId: string; similarity: string | null }[];
  recordedJudgment: RecordedJudgment | null;
  createdAt: string;
};
