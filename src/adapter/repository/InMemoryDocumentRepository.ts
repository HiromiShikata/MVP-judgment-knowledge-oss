import type { Document } from "../../domain/entity/Document.js";
import type {
  DocumentListInput,
  DocumentRepository,
} from "../../domain/usecase/adapter-interface/repository/DocumentRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
export class InMemoryDocumentRepository implements DocumentRepository {
  constructor(private readonly documents: Document[] = []) {}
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
    this.documents[index] = document;
  }
}
