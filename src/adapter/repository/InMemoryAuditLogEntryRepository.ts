import type {
  AuditLogEntry,
  AuditLogTargetKind,
  AuditLogTargetName,
} from "../../domain/entity/AuditLogEntry.js";
import type { AuditLogEntryRepository } from "../../domain/usecase/adapter-interface/repository/AuditLogEntryRepository.js";
import type { InMemoryTenantRecords } from "./InMemoryTenantData.js";

const isBeforeCursor = (
  entry: AuditLogEntry,
  before: Date,
  beforeEntryId: string | null,
): boolean => {
  const time = entry.occurredAt.getTime();
  const beforeTime = before.getTime();
  if (time !== beforeTime || beforeEntryId === null) return time < beforeTime;
  return entry.id < beforeEntryId;
};

export class InMemoryAuditLogEntryRepository
  implements AuditLogEntryRepository
{
  constructor(
    private readonly entries: AuditLogEntry[] = [],
    private readonly records: InMemoryTenantRecords = {
      tenants: [],
      users: [],
      roles: [],
      organizations: [],
      documents: [],
      judgmentCases: [],
      consultations: [],
      consultationAttachments: [],
    },
  ) {}

  async saveAuditLogEntry(entry: AuditLogEntry) {
    this.entries.push(entry);
  }

  async findAuditLogEntry(id: string) {
    return this.entries.find((entry) => entry.id === id) ?? null;
  }

  async listAuditLogEntries(input: {
    tenantId: string;
    before: Date | null;
    beforeEntryId?: string | null;
    limit: number;
  }) {
    return this.entries
      .filter(
        (entry) =>
          entry.tenantId === input.tenantId &&
          (input.before === null ||
            isBeforeCursor(entry, input.before, input.beforeEntryId ?? null)),
      )
      .sort(
        (left, right) =>
          right.occurredAt.getTime() - left.occurredAt.getTime() ||
          (left.id < right.id ? 1 : left.id > right.id ? -1 : 0),
      )
      .slice(0, input.limit);
  }

  async listAuditLogTargetNames(input: {
    tenantId: string;
    kind: AuditLogTargetKind;
    ids: string[];
  }): Promise<AuditLogTargetName[]> {
    const named: { id: string; tenantId: string | null; name: string }[] =
      input.kind === "user"
        ? this.records.users.map((item) => ({
            id: item.id,
            tenantId: item.tenantId,
            name: item.name,
          }))
        : input.kind === "role"
          ? this.records.roles.map((item) => ({
              id: item.id,
              tenantId: item.tenantId,
              name: item.name,
            }))
          : input.kind === "organization"
            ? this.records.organizations.map((item) => ({
                id: item.id,
                tenantId: item.tenantId,
                name: item.name,
              }))
            : this.records.documents.map((item) => ({
                id: item.id,
                tenantId: item.tenantId,
                name: item.title,
              }));
    return named
      .filter(
        (item) =>
          item.tenantId === input.tenantId && input.ids.includes(item.id),
      )
      .map((item) => ({ id: item.id, name: item.name }));
  }
}
