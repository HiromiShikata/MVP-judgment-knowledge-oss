export type ConsultationAttachment = {
  id: string;
  tenantId: string;
  consultationId: string;
  judgmentCaseId: string | null;
  kind: "image" | "csv";
  fileName: string;
  mediaType: string;
  byteSize: number;
  storageKey: string;
  createdAt: string;
};
