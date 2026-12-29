import type {
  Document,
  DocumentKind,
  DocumentStatus,
} from "../../domain/entity/Document.js";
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
});
export class D1DocumentRepository implements DocumentRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findDocumentById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,title,kind,url,page_count,status FROM document WHERE tenant_id=? AND id=?",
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
        "SELECT id,tenant_id,title,kind,url,page_count,status FROM document WHERE tenant_id=? AND (? IS NULL OR status=?) AND (?='' OR instr(lower(title), lower(?))>0) ORDER BY id LIMIT ? OFFSET ?",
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
  async saveDocument(document: Document) {
    await this.database
      .prepare(
        "INSERT INTO document (id,tenant_id,issue_number,title,kind,url,page_count,status) VALUES (?,?,?,?,?,?,?,?)",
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
      )
      .run();
  }
  async updateDocument(document: Document) {
    await this.database
      .prepare(
        "UPDATE document SET title=?,kind=?,url=?,page_count=?,status=? WHERE tenant_id=? AND id=?",
      )
      .bind(
        document.title,
        document.kind,
        document.url,
        document.pageCount,
        document.status,
        document.tenantId,
        document.id,
      )
      .run();
  }
}
