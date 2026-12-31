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
  saveDocument(document: Document): Promise<void>;
  updateDocument(document: Document): Promise<void>;
}
