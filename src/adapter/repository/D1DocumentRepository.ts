import type {
  Document,
  DocumentKind,
  DocumentStatus,
} from "../../domain/entity/Document.js";
import { EXTRACTION_STALE_AFTER_MS } from "../../domain/entity/Document.js";
import type {
  DocumentListInput,
  DocumentRepository,
} from "../../domain/usecase/adapter-interface/repository/DocumentRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const mapDocument = (row: Record<string, unknown>): Document => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  title: String(row.title),
  kind: String(row.kind) as DocumentKind,
  url: row.url === null ? null : String(row.url),
  pageCount: row.page_count === null ? null : Number(row.page_count),
  status: String(row.status) as DocumentStatus,
  extractionStartedAt:
    row.extraction_started_at == null
      ? null
      : new Date(String(row.extraction_started_at)),
  registeredByUserId:
    row.registered_by_user_id == null
      ? null
      : String(row.registered_by_user_id),
  registeredBySuperadmin: Number(row.registered_by_superadmin) === 1,
});
export class D1DocumentRepository implements DocumentRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findDocumentById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,title,kind,url,page_count,status,extraction_started_at,registered_by_user_id,registered_by_superadmin FROM document WHERE tenant_id=? AND id=?",
      )
      .bind(tenantId, id)
      .first();
    return row === null ? null : mapDocument(row);
  }
  async listDocuments(
    input: DocumentListInput,
  ): Promise<RepositoryPage<Document>> {
    const rows = await this.database
      .prepare(
        "SELECT id,tenant_id,title,kind,url,page_count,status,extraction_started_at,registered_by_user_id,registered_by_superadmin FROM document WHERE tenant_id=? AND (? IS NULL OR status=?) AND (?='' OR instr(lower(title), lower(?))>0) ORDER BY id LIMIT ? OFFSET ?",
      )
      .bind(
        input.tenantId,
        input.status,
        input.status,
        input.query,
        input.query,
        input.limit,
        input.offset,
      )
      .all();
    const count = await this.database
      .prepare(
        "SELECT COUNT(*) AS total FROM document WHERE tenant_id=? AND (? IS NULL OR status=?) AND (?='' OR instr(lower(title), lower(?))>0)",
      )
      .bind(
        input.tenantId,
        input.status,
        input.status,
        input.query,
        input.query,
      )
      .first();
    return {
      items: rows.results.map(mapDocument),
      total: Number(count?.total ?? 0),
    };
  }
  async startDocumentExtraction(
    tenantId: string,
    id: string,
    startedAt: Date,
    retryEmptyReview = false,
  ) {
    const row = await this.database
      .prepare(
        "UPDATE document SET status='extracting',extraction_started_at=? WHERE tenant_id=? AND id=? AND (status IN ('registered','failed') OR (status='extracting' AND extraction_started_at<?) OR (?=1 AND status='review' AND NOT EXISTS (SELECT 1 FROM judgment_case WHERE judgment_case.tenant_id=document.tenant_id AND judgment_case.document_id=document.id))) RETURNING id",
      )
      .bind(
        startedAt.toISOString(),
        tenantId,
        id,
        new Date(startedAt.getTime() - EXTRACTION_STALE_AFTER_MS).toISOString(),
        retryEmptyReview ? 1 : 0,
      )
      .first();
    return row !== null;
  }
  async restoreDocumentExtraction(
    tenantId: string,
    id: string,
    status: DocumentStatus,
    extractionStartedAt: Date | null,
  ) {
    await this.database
      .prepare(
        "UPDATE document SET status=?,extraction_started_at=? WHERE tenant_id=? AND id=?",
      )
      .bind(status, extractionStartedAt?.toISOString() ?? null, tenantId, id)
      .run();
  }
  async saveDocument(document: Document) {
    await this.database
      .prepare(
        "INSERT INTO document (id,tenant_id,issue_number,title,kind,url,page_count,status,registered_by_user_id,registered_by_superadmin) VALUES (?,?,?,?,?,?,?,?,?,?)",
      )
      .bind(
        document.id,
        document.tenantId,
        null,
        document.title,
        document.kind,
        document.url,
        document.pageCount,
        document.status,
        document.registeredByUserId ?? null,
        document.registeredBySuperadmin ? 1 : 0,
      )
      .run();
  }
  async updateDocument(document: Document) {
    await this.database
      .prepare(
        "UPDATE document SET title=?,kind=?,url=?,page_count=?,status=?,extraction_started_at=?,registered_by_user_id=?,registered_by_superadmin=? WHERE tenant_id=? AND id=?",
      )
      .bind(
        document.title,
        document.kind,
        document.url,
        document.pageCount,
        document.status,
        document.extractionStartedAt?.toISOString() ?? null,
        document.registeredByUserId ?? null,
        document.registeredBySuperadmin ? 1 : 0,
        document.tenantId,
        document.id,
      )
      .run();
  }
}
