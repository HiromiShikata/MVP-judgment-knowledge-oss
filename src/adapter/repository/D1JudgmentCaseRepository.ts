import type { JudgmentCase } from "../../domain/entity/JudgmentCase.js";
import type { JudgmentCaseRecord } from "../../domain/judgmentCase/JudgmentCaseRepository.js";
import type {
  JudgmentCaseListInput,
  JudgmentCaseRepository,
} from "../../domain/usecase/adapter-interface/repository/JudgmentCaseRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";

export type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
};
export type D1DatabaseLike = {
  prepare(sql: string): D1Statement;
  batch?(statements: D1Statement[]): Promise<unknown[]>;
};

const list = (value: unknown): string[] => {
  if (typeof value !== "string") return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [value];
  }
};
type JudgmentCaseRow = Record<string, unknown>;
const mapCase = (row: JudgmentCaseRow): JudgmentCase => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  situation: String(row.situation),
  decision: String(row.decision),
  reason: String(row.reason),
  quote: String(row.quote),
  documentId: row.document_id === null ? null : String(row.document_id),
  page: row.pdf_page === null ? null : Number(row.pdf_page),
  decidedOn: row.decided_on === null ? null : String(row.decided_on),
  criteriaIds: list(row.criteria_ids),
  deciders: list(row.deciders).map((value) => {
    const [id, organizationId, name] = value.split("\u0001");
    return { id, organizationId, name };
  }),
  status: String(row.status) as JudgmentCase["status"],
});
const visibilitySql = (
  ids: string[] | null,
): { sql: string; values: unknown[] } =>
  ids === null
    ? { sql: "", values: [] }
    : ids.length === 0
      ? { sql: " AND 1=0", values: [] }
      : {
          sql: ` AND EXISTS (SELECT 1 FROM judgment_case_decider visible_jcd JOIN decider visible_decider ON visible_decider.id=visible_jcd.decider_id WHERE visible_jcd.judgment_case_id=jc.id AND visible_decider.organization_id IN (${ids.map(() => "?").join(",")}))`,
          values: ids,
        };

export class D1JudgmentCaseRepository implements JudgmentCaseRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async listJudgmentCases(
    tenantId: string,
  ): Promise<Omit<JudgmentCaseRecord, "document">[]>;
  async listJudgmentCases(
    input: JudgmentCaseListInput,
  ): Promise<RepositoryPage<JudgmentCase>>;
  async listJudgmentCases(
    input: JudgmentCaseListInput | string,
  ): Promise<
    RepositoryPage<JudgmentCase> | Omit<JudgmentCaseRecord, "document">[]
  > {
    if (typeof input === "string") {
      const rows = await this.database
        .prepare(
          "SELECT jc.id,jc.situation,jc.decision,jc.reason,jc.quote,jc.pdf_page,jc.decided_on,jc.printed_page,d.title AS document_title,d.url AS document_url,jc.pdf_page AS document_page,(SELECT json_group_array(c.name) FROM judgment_case_criterion jcc JOIN judgment_criterion c ON c.id=jcc.criterion_id WHERE jcc.judgment_case_id=jc.id) AS criteria,(SELECT json_group_array(dec.name) FROM judgment_case_decider jcd JOIN decider dec ON dec.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id) AS deciders FROM judgment_case jc LEFT JOIN document d ON d.id=jc.document_id WHERE jc.tenant_id=? ORDER BY jc.id",
        )
        .bind(input)
        .all();
      return rows.results.map((row) => ({
        id: String(row.id),
        situation: String(row.situation),
        decision: String(row.decision),
        reason: String(row.reason),
        quote: String(row.quote),
        pdfPage: row.pdf_page === null ? null : Number(row.pdf_page),
        decidedOn: row.decided_on === null ? null : String(row.decided_on),
        printedPage:
          row.printed_page === null ? null : Number(row.printed_page),
        criteria: list(row.criteria),
        deciders: list(row.deciders),
      }));
    }
    return this.listJudgmentCasesPage(input);
  }
  private async listJudgmentCasesPage(
    input: JudgmentCaseListInput,
  ): Promise<RepositoryPage<JudgmentCase>> {
    const visibility = visibilitySql(input.viewableOrganizationIds);
    const filters = `${visibility.sql} AND (? IS NULL OR EXISTS (SELECT 1 FROM judgment_case_decider filter_jcd JOIN decider filter_d ON filter_d.id=filter_jcd.decider_id WHERE filter_jcd.judgment_case_id=jc.id AND filter_d.organization_id=?)) AND (? IS NULL OR EXISTS (SELECT 1 FROM judgment_case_criterion filter_jcc WHERE filter_jcc.judgment_case_id=jc.id AND filter_jcc.criterion_id=?)) AND (? IS NULL OR jc.document_id=?) AND (?='' OR instr(lower(jc.situation), lower(?))>0 OR instr(lower(jc.decision), lower(?))>0 OR instr(lower(jc.reason), lower(?))>0)`;
    const values = [
      input.tenantId,
      ...visibility.values,
      input.organizationId,
      input.organizationId,
      input.criterionId,
      input.criterionId,
      input.documentId,
      input.documentId,
      input.query,
      input.query,
      input.query,
      input.query,
    ];
    const select = `SELECT jc.id,jc.tenant_id,jc.document_id,jc.pdf_page,jc.decided_on,jc.situation,jc.decision,jc.reason,jc.quote,jc.status,(SELECT json_group_array(jcc.criterion_id) FROM judgment_case_criterion jcc WHERE jcc.judgment_case_id=jc.id) AS criteria_ids,(SELECT json_group_array(d.id || char(1) || d.organization_id || char(1) || d.name) FROM judgment_case_decider jcd JOIN decider d ON d.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id) AS deciders FROM judgment_case jc WHERE jc.tenant_id=? AND jc.status='extracted'${filters} ORDER BY jc.id LIMIT ? OFFSET ?`;
    const rows = await this.database
      .prepare(select)
      .bind(...values, input.limit, input.offset)
      .all<JudgmentCaseRow>();
    const count = await this.database
      .prepare(
        `SELECT COUNT(*) AS total FROM judgment_case jc WHERE jc.tenant_id=? AND jc.status='extracted'${filters}`,
      )
      .bind(...values)
      .first<{ total: number }>();
    return {
      items: rows.results.map(mapCase),
      total: Number(count?.total ?? 0),
    };
  }
  async findJudgmentCaseById(
    tenantId: string,
    id: string,
    viewableOrganizationIds: string[] | null,
  ): Promise<JudgmentCase | null> {
    const visibility = visibilitySql(viewableOrganizationIds);
    const row = await this.database
      .prepare(
        `SELECT jc.id,jc.tenant_id,jc.document_id,jc.pdf_page,jc.decided_on,jc.situation,jc.decision,jc.reason,jc.quote,jc.status,(SELECT json_group_array(jcc.criterion_id) FROM judgment_case_criterion jcc WHERE jcc.judgment_case_id=jc.id) AS criteria_ids,(SELECT json_group_array(d.id || char(1) || d.organization_id || char(1) || d.name) FROM judgment_case_decider jcd JOIN decider d ON d.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id) AS deciders FROM judgment_case jc WHERE jc.tenant_id=? AND jc.id=? AND jc.status='extracted'${visibility.sql}`,
      )
      .bind(tenantId, id, ...visibility.values)
      .first<JudgmentCaseRow>();
    return row === null ? null : mapCase(row);
  }
  async saveJudgmentCase(judgmentCase: JudgmentCase): Promise<void> {
    const statements = [
      this.database
        .prepare(
          "INSERT INTO judgment_case (id,tenant_id,document_id,issue_number,article_title,pdf_page,printed_page,decided_on,situation,decision,reason,quote,status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          judgmentCase.id,
          judgmentCase.tenantId,
          judgmentCase.documentId,
          null,
          "",
          judgmentCase.page,
          null,
          judgmentCase.decidedOn,
          judgmentCase.situation,
          judgmentCase.decision,
          judgmentCase.reason,
          judgmentCase.quote,
          judgmentCase.status,
        ),
      ...judgmentCase.deciders.flatMap((decider) => [
        this.database
          .prepare(
            "INSERT OR IGNORE INTO decider (id,tenant_id,organization_id,name) SELECT ?,tenant_id,?,? FROM organization WHERE id=? AND tenant_id=?",
          )
          .bind(
            decider.id,
            decider.organizationId,
            decider.name,
            decider.organizationId,
            judgmentCase.tenantId,
          ),
        this.database
          .prepare(
            "INSERT INTO judgment_case_decider (judgment_case_id,decider_id) VALUES (?,?)",
          )
          .bind(judgmentCase.id, decider.id),
      ]),
      ...judgmentCase.criteriaIds.map((criterionId) =>
        this.database
          .prepare(
            "INSERT INTO judgment_case_criterion (judgment_case_id,criterion_id) SELECT ?,id FROM judgment_criterion WHERE id=? AND tenant_id=?",
          )
          .bind(judgmentCase.id, criterionId, judgmentCase.tenantId),
      ),
    ];
    if (this.database.batch) await this.database.batch(statements);
    else for (const statement of statements) await statement.run();
  }
  async updateJudgmentCase(judgmentCase: JudgmentCase): Promise<void> {
    const statements = [
      this.database
        .prepare(
          "UPDATE judgment_case SET pdf_page=?,decided_on=?,situation=?,decision=?,reason=?,quote=?,status=? WHERE tenant_id=? AND id=?",
        )
        .bind(
          judgmentCase.page,
          judgmentCase.decidedOn,
          judgmentCase.situation,
          judgmentCase.decision,
          judgmentCase.reason,
          judgmentCase.quote,
          judgmentCase.status,
          judgmentCase.tenantId,
          judgmentCase.id,
        ),
      this.database
        .prepare("DELETE FROM judgment_case_decider WHERE judgment_case_id=?")
        .bind(judgmentCase.id),
      this.database
        .prepare(
          "DELETE FROM decider WHERE tenant_id=? AND NOT EXISTS (SELECT 1 FROM judgment_case_decider WHERE judgment_case_decider.decider_id=decider.id)",
        )
        .bind(judgmentCase.tenantId),
      this.database
        .prepare("DELETE FROM judgment_case_criterion WHERE judgment_case_id=?")
        .bind(judgmentCase.id),
      ...judgmentCase.deciders.flatMap((decider) => [
        this.database
          .prepare(
            "INSERT OR IGNORE INTO decider (id,tenant_id,organization_id,name) SELECT ?,tenant_id,?,? FROM organization WHERE id=? AND tenant_id=?",
          )
          .bind(
            decider.id,
            decider.organizationId,
            decider.name,
            decider.organizationId,
            judgmentCase.tenantId,
          ),
        this.database
          .prepare(
            "INSERT INTO judgment_case_decider (judgment_case_id,decider_id) VALUES (?,?)",
          )
          .bind(judgmentCase.id, decider.id),
      ]),
      ...judgmentCase.criteriaIds.map((criterionId) =>
        this.database
          .prepare(
            "INSERT INTO judgment_case_criterion (judgment_case_id,criterion_id) SELECT ?,id FROM judgment_criterion WHERE id=? AND tenant_id=?",
          )
          .bind(judgmentCase.id, criterionId, judgmentCase.tenantId),
      ),
    ];
    if (this.database.batch) await this.database.batch(statements);
    else for (const statement of statements) await statement.run();
  }
  async listJudgmentCasesByDocument(tenantId: string, documentId: string) {
    const rows = await this.database
      .prepare(
        "SELECT jc.id,jc.tenant_id,jc.document_id,jc.pdf_page,jc.decided_on,jc.situation,jc.decision,jc.reason,jc.quote,jc.status,(SELECT json_group_array(jcc.criterion_id) FROM judgment_case_criterion jcc WHERE jcc.judgment_case_id=jc.id) AS criteria_ids,(SELECT json_group_array(d.id || char(1) || d.organization_id || char(1) || d.name) FROM judgment_case_decider jcd JOIN decider d ON d.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id) AS deciders FROM judgment_case jc WHERE jc.tenant_id=? AND jc.document_id=? ORDER BY jc.id",
      )
      .bind(tenantId, documentId)
      .all<JudgmentCaseRow>();
    return rows.results.map(mapCase);
  }
}
