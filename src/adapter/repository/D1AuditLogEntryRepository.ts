import type {
  AuditLogEntry,
  AuditLogTargetKind,
  AuditLogTargetName,
} from "../../domain/entity/AuditLogEntry.js";
import type { AuditLogEntryRepository } from "../../domain/usecase/adapter-interface/repository/AuditLogEntryRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const auditLogTargetTable: Record<
  AuditLogTargetKind,
  readonly [table: string, nameColumn: string]
> = {
  user: ["user_account", "name"],
  role: ["role", "name"],
  organization: ["organization", "name"],
  document: ["document", "title"],
};

const toEntry = (row: Record<string, unknown>): AuditLogEntry => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  actorUserId: typeof row.actor_user_id === "string" ? row.actor_user_id : null,
  actorEmail: typeof row.actor_email === "string" ? row.actor_email : null,
  action: String(row.action),
  targetType: String(row.target_type),
  targetId: typeof row.target_id === "string" ? row.target_id : null,
  occurredAt: new Date(String(row.occurred_at)),
  ipAddress: typeof row.ip_address === "string" ? row.ip_address : null,
});

export class D1AuditLogEntryRepository implements AuditLogEntryRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async saveAuditLogEntry(entry: AuditLogEntry): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO audit_log_entry (id, tenant_id, actor_user_id, actor_email, action, target_type, target_id, occurred_at, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        entry.id,
        entry.tenantId,
        entry.actorUserId,
        entry.actorEmail,
        entry.action,
        entry.targetType,
        entry.targetId,
        entry.occurredAt.toISOString(),
        entry.ipAddress,
      )
      .run();
  }

  async findAuditLogEntry(id: string): Promise<AuditLogEntry | null> {
    const row = await this.database
      .prepare("SELECT * FROM audit_log_entry WHERE id = ?")
      .bind(id)
      .first();
    return row === null ? null : toEntry(row);
  }

  async listAuditLogEntries(input: {
    tenantId: string;
    before: Date | null;
    beforeEntryId?: string | null;
    limit: number;
  }): Promise<AuditLogEntry[]> {
    const beforeEntryId = input.beforeEntryId ?? null;
    const statement =
      input.before === null
        ? this.database
            .prepare(
              "SELECT * FROM audit_log_entry WHERE tenant_id = ? ORDER BY occurred_at DESC, id DESC LIMIT ?",
            )
            .bind(input.tenantId, input.limit)
        : beforeEntryId === null
          ? this.database
              .prepare(
                "SELECT * FROM audit_log_entry WHERE tenant_id = ? AND occurred_at < ? ORDER BY occurred_at DESC, id DESC LIMIT ?",
              )
              .bind(input.tenantId, input.before.toISOString(), input.limit)
          : this.database
              .prepare(
                "SELECT * FROM audit_log_entry WHERE tenant_id = ? AND (occurred_at < ? OR (occurred_at = ? AND id < ?)) ORDER BY occurred_at DESC, id DESC LIMIT ?",
              )
              .bind(
                input.tenantId,
                input.before.toISOString(),
                input.before.toISOString(),
                beforeEntryId,
                input.limit,
              );
    const result = await statement.all();
    return result.results.map(toEntry);
  }

  async listAuditLogTargetNames(input: {
    tenantId: string;
    kind: AuditLogTargetKind;
    ids: string[];
  }): Promise<AuditLogTargetName[]> {
    const [table, nameColumn] = auditLogTargetTable[input.kind];
    const result = await this.database
      .prepare(
        `SELECT id, ${nameColumn} AS name FROM ${table} WHERE tenant_id = ? AND id IN (SELECT value FROM json_each(?))`,
      )
      .bind(input.tenantId, JSON.stringify(input.ids))
      .all();
    return result.results.map((row) => ({
      id: String(row.id),
      name: String(row.name),
    }));
  }
}
