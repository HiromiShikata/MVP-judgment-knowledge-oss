import type { JudgmentCriterion } from "../../domain/entity/JudgmentCriterion.js";
import type {
  JudgmentCriterionListInput,
  JudgmentCriterionRepository,
  JudgmentCriterionSummary,
} from "../../domain/usecase/adapter-interface/repository/JudgmentCriterionRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

export class D1JudgmentCriterionRepository
  implements JudgmentCriterionRepository
{
  async findJudgmentCriterionById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,name FROM judgment_criterion WHERE tenant_id=? AND id=?",
      )
      .bind(tenantId, id)
      .first();
    return row === null
      ? null
      : {
          id: String(row.id),
          tenantId: String(row.tenant_id),
          name: String(row.name),
        };
  }
  constructor(private readonly database: D1DatabaseLike) {}
  async findJudgmentCriterionByName(
    tenantId: string,
    name: string,
  ): Promise<JudgmentCriterion | null> {
    const row =
      (await this.database
        .prepare(
          "SELECT id,tenant_id,name FROM judgment_criterion WHERE tenant_id=? AND name=?",
        )
        .bind?.(tenantId, name)
        .first()) ?? null;
    return row === null
      ? null
      : {
          id: String(row.id),
          tenantId: String(row.tenant_id),
          name: String(row.name),
        };
  }
  async listJudgmentCriteria(
    input: JudgmentCriterionListInput,
  ): Promise<RepositoryPage<JudgmentCriterionSummary>> {
    const query = input.query;
    const result = await this.database
      .prepare(
        "SELECT id,tenant_id,name,(SELECT COUNT(DISTINCT jcc.judgment_case_id) FROM judgment_case_criterion jcc JOIN judgment_case jc ON jc.id=jcc.judgment_case_id WHERE jcc.criterion_id=judgment_criterion.id AND jc.tenant_id=? AND jc.status='extracted' AND (? IS NULL OR EXISTS (SELECT 1 FROM judgment_case_decider jcd JOIN decider d ON d.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id AND d.organization_id IN (SELECT value FROM json_each(?))))) AS judgment_case_count,(SELECT COALESCE(json_group_array(o.name),'[]') FROM organization o WHERE EXISTS (SELECT 1 FROM judgment_case jc JOIN judgment_case_criterion jcc ON jcc.judgment_case_id=jc.id JOIN judgment_case_decider jcd ON jcd.judgment_case_id=jc.id JOIN decider d ON d.id=jcd.decider_id WHERE jcc.criterion_id=judgment_criterion.id AND d.organization_id=o.id AND jc.tenant_id=? AND jc.status='extracted' AND (? IS NULL OR d.organization_id IN (SELECT value FROM json_each(?))))) AS organization_names FROM judgment_criterion WHERE tenant_id=? AND instr(lower(name), lower(?))>0 AND (? IS NULL OR EXISTS (SELECT 1 FROM judgment_case_criterion vjcc JOIN judgment_case vjc ON vjc.id=vjcc.judgment_case_id JOIN judgment_case_decider vjcd ON vjcd.judgment_case_id=vjc.id JOIN decider vd ON vd.id=vjcd.decider_id WHERE vjcc.criterion_id=judgment_criterion.id AND vjc.tenant_id=? AND vjc.status='extracted' AND vd.organization_id IN (SELECT value FROM json_each(?)))) ORDER BY name LIMIT ? OFFSET ?",
      )
      .bind(
        input.tenantId,
        input.viewableOrganizationIds === null
          ? null
          : JSON.stringify(input.viewableOrganizationIds),
        JSON.stringify(input.viewableOrganizationIds ?? []),
        input.tenantId,
        input.viewableOrganizationIds === null
          ? null
          : JSON.stringify(input.viewableOrganizationIds),
        JSON.stringify(input.viewableOrganizationIds ?? []),
        input.tenantId,
        query,
        input.viewableOrganizationIds === null
          ? null
          : JSON.stringify(input.viewableOrganizationIds),
        input.tenantId,
        JSON.stringify(input.viewableOrganizationIds ?? []),
        input.limit,
        input.offset,
      )
      .all();
    const items = result.results
      .map((row) => ({
        id: String(row.id),
        tenantId: String(row.tenant_id),
        name: String(row.name),
        judgmentCaseCount: Number(row.judgment_case_count),
        organizationNames:
          typeof row.organization_names === "string"
            ? (JSON.parse(row.organization_names) as string[])
            : [],
      }))
      .filter((item) => item.judgmentCaseCount > 0);
    const count = await this.database
      .prepare(
        "SELECT COUNT(*) AS total FROM judgment_criterion c WHERE c.tenant_id=? AND instr(lower(c.name), lower(?))>0 AND EXISTS (SELECT 1 FROM judgment_case_criterion jcc JOIN judgment_case jc ON jc.id=jcc.judgment_case_id WHERE jcc.criterion_id=c.id AND jc.tenant_id=? AND jc.status='extracted' AND (? IS NULL OR EXISTS (SELECT 1 FROM judgment_case_decider jcd JOIN decider d ON d.id=jcd.decider_id WHERE jcd.judgment_case_id=jc.id AND d.organization_id IN (SELECT value FROM json_each(?)))))",
      )
      .bind(
        input.tenantId,
        query,
        input.tenantId,
        input.viewableOrganizationIds === null
          ? null
          : JSON.stringify(input.viewableOrganizationIds),
        JSON.stringify(input.viewableOrganizationIds ?? []),
      )
      .first<{ total: number }>();
    return { items, total: Number(count?.total ?? 0) };
  }
  async saveJudgmentCriterion(criterion: JudgmentCriterion): Promise<void> {
    await this.database
      .prepare(
        "INSERT INTO judgment_criterion (id,tenant_id,name) VALUES (?,?,?)",
      )
      .bind?.(criterion.id, criterion.tenantId, criterion.name)
      .run();
  }
}
