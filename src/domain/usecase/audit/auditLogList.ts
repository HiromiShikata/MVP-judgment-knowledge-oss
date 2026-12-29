import {
  type AuditLogEntry,
  type AuditLogEntryWithTargetName,
  type AuditLogTargetKind,
  auditLogTargetKinds,
  isAuditLogTargetKind,
} from "../../entity/AuditLogEntry.js";
import { ForbiddenError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { authenticate, requirePermission } from "../sessionAuth.js";

const targetNamesByKind = async (
  dependencies: AppDependencies,
  tenantId: string,
  entries: AuditLogEntry[],
): Promise<Map<AuditLogTargetKind, Map<string, string>>> => {
  const namesByKind = new Map<AuditLogTargetKind, Map<string, string>>();
  for (const kind of auditLogTargetKinds) {
    const ids = entries.flatMap((entry) =>
      entry.targetType === kind && entry.targetId !== null
        ? [entry.targetId]
        : [],
    );
    if (ids.length === 0) continue;
    const names =
      await dependencies.auditLogEntryRepository.listAuditLogTargetNames({
        tenantId,
        kind,
        ids: [...new Set(ids)],
      });
    namesByKind.set(kind, new Map(names.map((item) => [item.id, item.name])));
  }
  return namesByKind;
};

export const auditLogList = async (
  dependencies: AppDependencies,
  token: string,
  input: { before: Date | null; beforeEntryId: string | null; limit: number },
): Promise<{ items: AuditLogEntryWithTargetName[] }> => {
  const auth = await authenticate(dependencies, token);
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new ForbiddenError();
  requirePermission(auth, "viewAuditLog");
  const entries =
    await dependencies.auditLogEntryRepository.listAuditLogEntries({
      tenantId,
      before: input.before,
      beforeEntryId: input.beforeEntryId,
      limit: input.limit,
    });
  const namesByKind = await targetNamesByKind(dependencies, tenantId, entries);
  return {
    items: entries.map((entry) => ({
      ...entry,
      targetName:
        isAuditLogTargetKind(entry.targetType) && entry.targetId !== null
          ? (namesByKind.get(entry.targetType)?.get(entry.targetId) ?? null)
          : null,
    })),
  };
};
