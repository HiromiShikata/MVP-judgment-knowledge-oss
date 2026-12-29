import type { AuditLogEntry } from "../../entity/AuditLogEntry.js";
import type { AppDependencies } from "../adapter-interface/ports.js";

export type AuditLogRecordInput = Omit<AuditLogEntry, "id" | "occurredAt">;

export const auditLogRecord = async (
  dependencies: AppDependencies,
  input: AuditLogRecordInput,
): Promise<void> => {
  if (!dependencies.paidSaas.enabled) return;
  await dependencies.auditLogEntryRepository.saveAuditLogEntry({
    ...input,
    id: dependencies.tokenGenerator.generate(),
    occurredAt: dependencies.clock.now(),
  });
};

export const auditLogRecordOnce = async (
  dependencies: AppDependencies,
  id: string,
  input: AuditLogRecordInput,
): Promise<void> => {
  if (!dependencies.paidSaas.enabled) return;
  const repository = dependencies.auditLogEntryRepository;
  if ((await repository.findAuditLogEntry(id)) !== null) return;
  await repository.saveAuditLogEntry({
    ...input,
    id,
    occurredAt: dependencies.clock.now(),
  });
};
