import { afterEach, describe, expect, it, vi } from "vitest";
import { createInMemoryDependencies } from "../../adapter/repository/createInMemoryDependencies.js";
import { InMemoryDocumentRepository } from "../../adapter/repository/InMemoryDocumentRepository.js";
import type { Document } from "../entity/Document.js";
import type { Organization } from "../entity/Organization.js";
import type { User } from "../entity/User.js";
import { documentExtractionStart } from "./documentExtractionStart.js";

const tenantId = "tenant-a";
const user: User = {
  id: "user-1",
  email: "extractor@example.test",
  name: "Extractor",
  passwordHash: "hash",
  status: "active",
  tenantId,
  roleIds: [],
  organizationIds: ["organization-1"],
  viewableOrganizationIds: ["organization-1"],
};
const organization: Organization = {
  id: "organization-1",
  tenantId,
  name: "Extractor organization",
};

afterEach(() => {
  vi.useRealTimers();
});

class InMemoryDocumentRepositoryWithDatabaseUpdateSemantics extends InMemoryDocumentRepository {
  async updateDocument(document: Document) {
    const current = await this.findDocumentById(document.tenantId, document.id);
    if (!current) throw new Error("Document not found");
    await super.updateDocument({
      ...document,
      extractionStartedAt: current.extractionStartedAt,
    });
  }
}

describe("documentExtractionStart", () => {
  it("preserves a stale document status and extraction timestamp after a daily limit rejection", async () => {
    const previousStart = new Date("2026-12-30T23:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T00:00:00.000Z"));
    const document: Document = {
      id: "document-1",
      tenantId,
      title: "Daily limit document",
      kind: "url",
      url: "https://example.test/document",
      pageCount: null,
      status: "extracting",
      extractionStartedAt: previousStart,
      registeredByUserId: user.id,
      registeredBySuperadmin: false,
    };
    const documentRepository =
      new InMemoryDocumentRepositoryWithDatabaseUpdateSemantics([document]);
    const dependencies = createInMemoryDependencies({
      users: [user],
      organizations: [organization],
      documentRepository,
      documentExtraction: {
        extractJudgmentCases: async () => {
          throw new Error("daily limit");
        },
      },
    });

    await expect(
      documentExtractionStart(dependencies, {
        tenantId,
        documentId: document.id,
        requester: { user, permissions: ["registerDocuments"] },
        isDailyLimitExceeded: (error) =>
          error instanceof Error && error.message === "daily limit",
        reportFailure: () => undefined,
      }),
    ).rejects.toThrow("daily limit");

    const saved = await dependencies.documentRepository.findDocumentById(
      tenantId,
      document.id,
    );
    expect(saved).toMatchObject({
      status: "extracting",
      extractionStartedAt: previousStart,
    });
  });
});
