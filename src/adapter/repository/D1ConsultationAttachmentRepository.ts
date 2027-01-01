import type { ConsultationAttachment } from "../../domain/entity/ConsultationAttachment.js";
import type { ConsultationAttachmentRepository } from "../../domain/usecase/adapter-interface/repository/ConsultationAttachmentRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const map = (row: Record<string, unknown>): ConsultationAttachment => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  consultationId: String(row.consultation_id),
  judgmentCaseId:
    row.judgment_case_id === null ? null : String(row.judgment_case_id),
  kind: String(row.kind) as ConsultationAttachment["kind"],
  fileName: String(row.file_name),
  mediaType: String(row.media_type),
  byteSize: Number(row.byte_size),
  storageKey: String(row.storage_key),
  createdAt: String(row.created_at),
});
export class D1ConsultationAttachmentRepository
  implements ConsultationAttachmentRepository
{
  constructor(private readonly database: D1DatabaseLike) {}
  async save(item: ConsultationAttachment) {
    await this.database
      .prepare(
        "INSERT INTO consultation_attachment (id,tenant_id,consultation_id,judgment_case_id,kind,file_name,media_type,byte_size,storage_key,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      )
      .bind(
        item.id,
        item.tenantId,
        item.consultationId,
        item.judgmentCaseId,
        item.kind,
        item.fileName,
        item.mediaType,
        item.byteSize,
        item.storageKey,
        item.createdAt,
      )
      .run();
  }
  async findById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT * FROM consultation_attachment WHERE tenant_id=? AND id=?",
      )
      .bind(tenantId, id)
      .first<Record<string, unknown>>();
    return row ? map(row) : null;
  }
  async listByTenant(tenantId: string) {
    const rows = await this.database
      .prepare(
        "SELECT * FROM consultation_attachment WHERE tenant_id=? ORDER BY rowid",
      )
      .bind(tenantId)
      .all<Record<string, unknown>>();
    return rows.results.map(map);
  }
  async listByConsultation(tenantId: string, consultationId: string) {
    const rows = await this.database
      .prepare(
        "SELECT * FROM consultation_attachment WHERE tenant_id=? AND consultation_id=? ORDER BY rowid",
      )
      .bind(tenantId, consultationId)
      .all<Record<string, unknown>>();
    return rows.results.map(map);
  }
  async listByJudgmentCase(tenantId: string, judgmentCaseId: string) {
    const rows = await this.database
      .prepare(
        "SELECT * FROM consultation_attachment WHERE tenant_id=? AND judgment_case_id=? ORDER BY rowid",
      )
      .bind(tenantId, judgmentCaseId)
      .all<Record<string, unknown>>();
    return rows.results.map(map);
  }
  async listByJudgmentCases(tenantId: string, judgmentCaseIds: string[]) {
    if (judgmentCaseIds.length === 0) return [];
    const attachments: ConsultationAttachment[] = [];
    for (let offset = 0; offset < judgmentCaseIds.length; offset += 99) {
      const ids = judgmentCaseIds.slice(offset, offset + 99);
      const rows = await this.database
        .prepare(
          `SELECT * FROM consultation_attachment WHERE tenant_id=? AND judgment_case_id IN (${ids.map(() => "?").join(",")}) ORDER BY rowid`,
        )
        .bind(tenantId, ...ids)
        .all<Record<string, unknown>>();
      attachments.push(...rows.results.map(map));
    }
    return attachments;
  }
  async setJudgmentCase(
    tenantId: string,
    consultationId: string,
    judgmentCaseId: string,
  ) {
    await this.database
      .prepare(
        "UPDATE consultation_attachment SET judgment_case_id=? WHERE tenant_id=? AND consultation_id=?",
      )
      .bind(judgmentCaseId, tenantId, consultationId)
      .run();
  }
  async delete(tenantId: string, id: string) {
    await this.database
      .prepare("DELETE FROM consultation_attachment WHERE tenant_id=? AND id=?")
      .bind(tenantId, id)
      .run();
  }
}
