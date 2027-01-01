import { ForbiddenError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import type { TenantDataExport } from "../adapter-interface/repository/TenantDataRepository.js";
import { auditLogRecord } from "../audit/auditLogRecord.js";
import { authenticate } from "../sessionAuth.js";
import { requireTenantExportAccess } from "./tenantExportAccess.js";

export type TenantExportFile = { fileName: string; data: TenantDataExport };

export const tenantExportGet = async (
  dependencies: AppDependencies,
  input: { token: string; ipAddress: string | null },
): Promise<TenantExportFile> => {
  const auth = await authenticate(dependencies, input.token);
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new ForbiddenError();
  await requireTenantExportAccess(dependencies, auth, tenantId);
  const exportedOn = dependencies.clock.now().toISOString().slice(0, 10);
  const data = await dependencies.tenantData.exportAll(tenantId);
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
    fileName: `tenant-export-${exportedOn}.json`,
    data,
  };
};
