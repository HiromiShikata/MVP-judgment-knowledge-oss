export type RecordedJudgment = {
  judgmentCaseId: string;
  decision: string;
  reason: string;
};
export type Consultation = {
  id: string;
  tenantId: string;
  askerId: string;
  situation: string;
  caseIds: string[];
  recordedJudgment: RecordedJudgment | null;
  createdAt: string;
};
