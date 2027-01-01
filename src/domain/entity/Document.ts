export const EXTRACTION_STALE_AFTER_MS = 10 * 60 * 1000;
export type DocumentKind = "pdf" | "url";
export type DocumentStatus =
  "registered" | "extracting" | "review" | "extracted" | "failed";
export type Document = {
  id: string;
  tenantId: string;
  title: string;
  kind: DocumentKind;
  url: string | null;
  pageCount: number | null;
  status: DocumentStatus;
  extractionStartedAt?: Date | null;
  registeredByUserId?: string | null;
  registeredBySuperadmin?: boolean;
};
