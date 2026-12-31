import type { Document, DocumentStatus } from "../entity/Document.js";
import type { DocumentRepository } from "./adapter-interface/repository/DocumentRepository.js";
import type { JudgmentCaseRepository } from "./adapter-interface/repository/JudgmentCaseRepository.js";
export const documentUpdateStatus = async (
  repository: DocumentRepository,
  judgmentCaseRepository: JudgmentCaseRepository,
  document: Document,
  status: DocumentStatus,
): Promise<Document> => {
  if (
    status !== "extracted" ||
    (document.status !== "review" && document.status !== "extracted")
  )
    throw new Error("Invalid document status transition");
  document.status = status;
  await repository.updateDocument(document);
  const cases = await judgmentCaseRepository.listJudgmentCasesByDocument(
    document.tenantId,
    document.id,
  );
  for (const judgmentCase of cases) {
    if (judgmentCase.status !== status) {
      judgmentCase.status = status;
      await judgmentCaseRepository.updateJudgmentCase(judgmentCase);
    }
  }
  return document;
};
