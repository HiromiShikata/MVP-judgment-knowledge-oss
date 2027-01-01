import { NotFoundError } from "../../entity/DomainError.js";
import type { LegalDocument } from "../adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { legalDocumentKinds } from "./signupOfferingGet.js";

export const legalDocumentGet = async (
  dependencies: AppDependencies,
  kind: string,
): Promise<LegalDocument> => {
  const known = legalDocumentKinds.find((item) => item === kind);
  if (known === undefined) throw new NotFoundError();
  const document = await dependencies.legalDocuments.get(known);
  if (document === null) throw new NotFoundError();
  return document;
};
