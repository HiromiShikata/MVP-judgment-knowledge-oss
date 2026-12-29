import type {
  AuditLogEntry,
  AuditLogTargetKind,
  AuditLogTargetName,
} from "../../../entity/AuditLogEntry.js";

export interface AuditLogEntryRepository {
  saveAuditLogEntry(entry: AuditLogEntry): Promise<void>;
  findAuditLogEntry(id: string): Promise<AuditLogEntry | null>;
  listAuditLogEntries(input: {
    tenantId: string;
    before: Date | null;
    beforeEntryId?: string | null;
    limit: number;
  }): Promise<AuditLogEntry[]>;
  listAuditLogTargetNames(input: {
    tenantId: string;
    kind: AuditLogTargetKind;
    ids: string[];
  }): Promise<AuditLogTargetName[]>;
}
