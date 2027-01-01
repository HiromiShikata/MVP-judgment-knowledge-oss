import type {
  LegalDocument,
  LegalDocumentKind,
  LegalDocumentPort,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class InMemoryLegalDocuments implements LegalDocumentPort {
  constructor(
    private readonly documents: Partial<
      Record<LegalDocumentKind, LegalDocument>
    > = {},
  ) {}

  async get(kind: LegalDocumentKind): Promise<LegalDocument | null> {
    return this.documents[kind] ?? null;
  }
}
