import type { Consultation } from "../../domain/entity/Consultation.js";
import type {
  ConsultationListInput,
  ConsultationRepository,
} from "../../domain/usecase/adapter-interface/repository/ConsultationRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const mapConsultation = (
  row: Record<string, unknown>,
  caseIds: string[],
): Consultation => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  askerId: String(row.asker_id),
  situation: String(row.situation),
  caseIds,
  recordedJudgment:
    row.recorded_judgment_case_id === null
      ? null
      : {
          judgmentCaseId: String(row.recorded_judgment_case_id),
          decision: String(row.recorded_decision),
          reason: String(row.recorded_reason),
        },
  createdAt: String(row.created_at),
});
export class D1ConsultationRepository implements ConsultationRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findConsultationById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT consultation.*, recorded.decision AS recorded_decision, recorded.reason AS recorded_reason FROM consultation LEFT JOIN judgment_case recorded ON recorded.id=consultation.recorded_judgment_case_id AND recorded.tenant_id=consultation.tenant_id WHERE consultation.tenant_id=? AND consultation.id=?",
      )
      .bind(tenantId, id)
      .first();
    return row === null
      ? null
      : mapConsultation(row, await this.caseIds(String(row.id)));
  }
  async listConsultations(
    input: ConsultationListInput,
  ): Promise<RepositoryPage<Consultation>> {
    const organizationClause = !input.organizationScope
      ? "asker_id=?"
      : input.viewableOrganizationIds === null
        ? "1=1"
        : input.viewableOrganizationIds.length === 0
          ? "asker_id=?"
          : `(asker_id=? OR EXISTS (SELECT 1 FROM user_organization uo WHERE uo.user_id=asker_id AND uo.organization_id IN (${input.viewableOrganizationIds.map(() => "?").join(",")})))`;
    const visibilityValues = input.organizationScope
      ? input.viewableOrganizationIds === null
        ? []
        : [input.askerId, ...input.viewableOrganizationIds]
      : [input.askerId];
    const rows = await this.database
      .prepare(
        `SELECT consultation.*, recorded.decision AS recorded_decision, recorded.reason AS recorded_reason FROM consultation LEFT JOIN judgment_case recorded ON recorded.id=consultation.recorded_judgment_case_id AND recorded.tenant_id=consultation.tenant_id WHERE consultation.tenant_id=? AND (${organizationClause}) AND (? IS NULL OR (?='recorded')=(recorded_judgment_case_id IS NOT NULL)) AND (?='' OR instr(lower(consultation.situation), lower(?))>0) ORDER BY (recorded_judgment_case_id IS NOT NULL), created_at DESC LIMIT ? OFFSET ?`,
      )
      .bind(
        input.tenantId,
        ...visibilityValues,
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
        `SELECT COUNT(*) AS total FROM consultation WHERE tenant_id=? AND (${organizationClause}) AND (? IS NULL OR (?='recorded')=(recorded_judgment_case_id IS NOT NULL)) AND (?='' OR instr(lower(situation), lower(?))>0)`,
      )
      .bind(
        input.tenantId,
        ...visibilityValues,
        input.status,
        input.status,
        input.query,
        input.query,
      )
      .first<{ total: number }>();
    return {
      items: await Promise.all(
        rows.results.map(async (row) =>
          mapConsultation(row, await this.caseIds(String(row.id))),
        ),
      ),
      total: Number(count?.total ?? 0),
    };
  }
  async saveConsultation(consultation: Consultation) {
    const statements = [
      this.database
        .prepare(
          "INSERT INTO consultation (id,tenant_id,asker_id,situation,created_at,recorded_judgment_case_id) VALUES (?,?,?,?,?,?)",
        )
        .bind(
          consultation.id,
          consultation.tenantId,
          consultation.askerId,
          consultation.situation,
          consultation.createdAt,
          consultation.recordedJudgment?.judgmentCaseId ?? null,
        ),
      ...consultation.caseIds.map((caseId, index) =>
        this.database
          .prepare(
            "INSERT INTO consultation_judgment_case (consultation_id,judgment_case_id,rank) SELECT ?,id,? FROM judgment_case WHERE id=? AND tenant_id=?",
          )
          .bind(consultation.id, index + 1, caseId, consultation.tenantId),
      ),
    ];
    if (this.database.batch) await this.database.batch(statements);
    else for (const statement of statements) await statement.run();
  }
  async updateConsultation(consultation: Consultation) {
    await this.database
      .prepare(
        "UPDATE consultation SET recorded_judgment_case_id=? WHERE tenant_id=? AND id=?",
      )
      .bind(
        consultation.recordedJudgment?.judgmentCaseId ?? null,
        consultation.tenantId,
        consultation.id,
      )
      .run();
  }
  private async caseIds(id: string) {
    const rows = await this.database
      .prepare(
        "SELECT judgment_case_id FROM consultation_judgment_case WHERE consultation_id=? ORDER BY rank",
      )
      .bind(id)
      .all();
    return rows.results.map((row) => String(row.judgment_case_id));
  }
}
