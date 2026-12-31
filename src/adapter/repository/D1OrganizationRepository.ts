import type { Organization } from "../../domain/entity/Organization.js";
import type {
  OrganizationListInput,
  OrganizationRepository,
} from "../../domain/usecase/adapter-interface/repository/OrganizationRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const map = (row: Record<string, unknown>): Organization => ({
  id: String(row.id),
  tenantId: String(row.tenant_id),
  name: String(row.name),
});
export class D1OrganizationRepository implements OrganizationRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findOrganizationById(tenantId: string, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,name FROM organization WHERE tenant_id=? AND id=?",
      )
      .bind(tenantId, id)
      .first();
    return row === null ? null : map(row);
  }
  async findOrganizationByName(tenantId: string, name: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,name FROM organization WHERE tenant_id=? AND name=?",
      )
      .bind(tenantId, name)
      .first();
    return row === null ? null : map(row);
  }
  async listOrganizations(
    input: OrganizationListInput,
  ): Promise<RepositoryPage<Organization>> {
    const visibility =
      input.viewableOrganizationIds === null
        ? ""
        : input.viewableOrganizationIds.length === 0
          ? " AND 1=0"
          : ` AND id IN (${input.viewableOrganizationIds.map(() => "?").join(",")})`;
    const values = [
      input.tenantId,
      ...(input.viewableOrganizationIds ?? []),
      input.query,
      input.query,
    ];
    const rows = await this.database
      .prepare(
        `SELECT id,tenant_id,name FROM organization WHERE tenant_id=?${visibility} AND (?='' OR instr(lower(name), lower(?))>0) ORDER BY name LIMIT ? OFFSET ?`,
      )
      .bind(...values, input.limit, input.offset)
      .all();
    const count = await this.database
      .prepare(
        `SELECT COUNT(*) AS total FROM organization WHERE tenant_id=?${visibility} AND (?='' OR instr(lower(name), lower(?))>0)`,
      )
      .bind(...values)
      .first<{ total: number }>();
    return { items: rows.results.map(map), total: Number(count?.total ?? 0) };
  }
  async countOrganizationUsers(organizationId: string) {
    const row = await this.database
      .prepare(
        "SELECT COUNT(*) AS total FROM user_organization uo JOIN organization o ON o.id=uo.organization_id WHERE o.id=? AND uo.organization_id=?",
      )
      .bind(organizationId, organizationId)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  }
  async countOrganizationJudgmentCases(organizationId: string) {
    const row = await this.database
      .prepare(
        "SELECT COUNT(DISTINCT jc.id) AS total FROM judgment_case jc JOIN judgment_case_decider jcd ON jcd.judgment_case_id=jc.id JOIN decider d ON d.id=jcd.decider_id JOIN organization o ON o.id=d.organization_id WHERE o.id=? AND jc.tenant_id=o.tenant_id AND jc.status='extracted'",
      )
      .bind(organizationId)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  }
  async saveOrganization(organization: Organization) {
    await this.database
      .prepare("INSERT INTO organization (id,tenant_id,name) VALUES (?,?,?)")
      .bind(organization.id, organization.tenantId, organization.name)
      .run();
  }
  async updateOrganization(organization: Organization) {
    await this.database
      .prepare("UPDATE organization SET name=? WHERE tenant_id=? AND id=?")
      .bind(organization.name, organization.tenantId, organization.id)
      .run();
  }
}
