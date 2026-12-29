import type { Document } from "../entity/Document.js";
import type { DocumentRepository } from "./adapter-interface/repository/DocumentRepository.js";
import type { FileStorage } from "./adapter-interface/repository/FileStorage.js";
export const documentCreate = async (
  repository: DocumentRepository,
  storage: FileStorage,
  document: Document,
  bytes: Uint8Array | null,
): Promise<Document> => {
  await repository.saveDocument(document);
  if (bytes !== null) await storage.putFile(document.id, bytes);
  return document;
};
