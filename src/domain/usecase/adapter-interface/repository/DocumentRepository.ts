import type { Document } from "../../../entity/Document.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export type DocumentListInput = {
  tenantId: string;
  status: string | null;
  query: string;
  limit: number;
  offset: number;
};
export interface DocumentRepository {
  findDocumentById(tenantId: string, id: string): Promise<Document | null>;
  listDocuments(input: DocumentListInput): Promise<RepositoryPage<Document>>;
  startDocumentExtraction(
    tenantId: string,
    id: string,
    startedAt: Date,
    retryEmptyReview?: boolean,
  ): Promise<boolean>;
  restoreDocumentExtraction(
    tenantId: string,
    id: string,
    status: Document["status"],
    extractionStartedAt: Date | null,
  ): Promise<void>;
  saveDocument(document: Document): Promise<void>;
  updateDocument(document: Document): Promise<void>;
}
