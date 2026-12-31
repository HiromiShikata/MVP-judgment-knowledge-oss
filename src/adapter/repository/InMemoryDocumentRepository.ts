import type { Document } from "../../domain/entity/Document.js";
import { EXTRACTION_STALE_AFTER_MS } from "../../domain/entity/Document.js";
import type {
  DocumentListInput,
  DocumentRepository,
} from "../../domain/usecase/adapter-interface/repository/DocumentRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
export class InMemoryDocumentRepository implements DocumentRepository {
  private readonly documents: Document[];
  constructor(documents: Document[] = []) {
    this.documents = documents.map((document) => ({
      ...document,
      registeredByUserId: document.registeredByUserId ?? null,
      registeredBySuperadmin: document.registeredBySuperadmin ?? false,
    }));
  }
  async findDocumentById(tenantId: string, id: string) {
    return (
      this.documents.find(
        (document) => document.tenantId === tenantId && document.id === id,
      ) ?? null
    );
  }
  async listDocuments(
    input: DocumentListInput,
  ): Promise<RepositoryPage<Document>> {
    const items = this.documents.filter(
      (document) =>
        document.tenantId === input.tenantId &&
        (input.status === null || document.status === input.status) &&
        (!input.query || document.title.includes(input.query)),
    );
    return {
      items: items.slice(input.offset, input.offset + input.limit),
      total: items.length,
    };
  }
  async startDocumentExtraction(
    tenantId: string,
    id: string,
    startedAt: Date,
    retryEmptyReview = false,
  ) {
    const index = this.documents.findIndex(
      (document) =>
        document.tenantId === tenantId &&
        document.id === id &&
        ((retryEmptyReview && document.status === "review") ||
          document.status === "registered" ||
          document.status === "failed" ||
          (document.status === "extracting" &&
            document.extractionStartedAt != null &&
            document.extractionStartedAt.getTime() <
              startedAt.getTime() - EXTRACTION_STALE_AFTER_MS)),
    );
    if (index < 0) return false;
    this.documents[index] = {
      ...this.documents[index],
      status: "extracting",
      extractionStartedAt: startedAt,
    };
    return true;
  }
  async restoreDocumentExtraction(
    tenantId: string,
    id: string,
    status: Document["status"],
    extractionStartedAt: Date | null,
  ) {
    const index = this.documents.findIndex(
      (document) => document.tenantId === tenantId && document.id === id,
    );
    if (index < 0) throw new Error("Document not found");
    this.documents[index] = {
      ...this.documents[index],
      status,
      extractionStartedAt,
    };
  }
  async saveDocument(document: Document) {
    if (this.documents.some((item) => item.id === document.id))
      throw new Error("Document already exists");
    this.documents.push(document);
  }
  async updateDocument(document: Document) {
    const index = this.documents.findIndex(
      (item) => item.id === document.id && item.tenantId === document.tenantId,
    );
    if (index < 0) throw new Error("Document not found");
    this.documents[index] = { ...this.documents[index], ...document };
  }
}
