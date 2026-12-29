import { ForbiddenError, NotFoundError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate } from "../sessionAuth.js";
import { requireTenantExportAccess } from "./tenantExportAccess.js";

export type TenantExportDocumentFile = { fileName: string; bytes: Uint8Array };

export const tenantExportDocumentFileGet = async (
  dependencies: AppDependencies,
  input: { token: string; documentId: string; ipAddress: string | null },
): Promise<TenantExportDocumentFile> => {
  const auth = await authenticate(dependencies, input.token);
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new ForbiddenError();
  await requireTenantExportAccess(dependencies, auth, tenantId);
  const document = await dependencies.documentRepository.findDocumentById(
    tenantId,
    input.documentId,
  );
  if (!document) throw new NotFoundError();
  const bytes = await dependencies.fileStorage.getFile(document.id);
  if (bytes === null) throw new NotFoundError();
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "documentDownloaded",
    targetType: "document",
    targetId: document.id,
    ipAddress: input.ipAddress,
  });
  return { fileName: `document-${document.id}.pdf`, bytes };
};
