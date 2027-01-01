import { ForbiddenError, NotFoundError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate } from "../sessionAuth.js";
import { requireTenantExportAccess } from "./tenantExportAccess.js";

export type TenantExportConsultationAttachmentFile = {
  fileName: string;
  mediaType: string;
  bytes: Uint8Array;
};

export const tenantExportConsultationAttachmentFileGet = async (
  dependencies: AppDependencies,
  input: { token: string; attachmentId: string; ipAddress: string | null },
): Promise<TenantExportConsultationAttachmentFile> => {
  const auth = await authenticate(dependencies, input.token);
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new ForbiddenError();
  await requireTenantExportAccess(dependencies, auth, tenantId);
  const attachment =
    await dependencies.consultationAttachmentRepository.findById(
      tenantId,
      input.attachmentId,
    );
  if (!attachment) throw new NotFoundError();
  const bytes = await dependencies.fileStorage.getFile(attachment.storageKey);
  if (bytes === null) throw new NotFoundError();
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "tenantExported",
    targetType: "tenant",
    targetId: tenantId,
    ipAddress: input.ipAddress,
  });
  return {
    fileName: attachment.fileName,
    mediaType: attachment.mediaType,
    bytes,
  };
};
