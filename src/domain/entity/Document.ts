export type DocumentKind = "pdf" | "url";
export type DocumentStatus = "registered" | "review" | "extracted" | "failed";
export type Document = {
  id: string;
  tenantId: string;
  title: string;
  kind: DocumentKind;
  url: string | null;
  pageCount: number | null;
  status: DocumentStatus;
};
