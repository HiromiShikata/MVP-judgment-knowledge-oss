import type { Role } from "../../domain/entity/Role.js";
import type { RoleRepository } from "../../domain/usecase/adapter-interface/repository/RoleRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const map = (r: Record<string, unknown>): Role => ({
  id: String(r.id),
  tenantId: r.tenant_id === null ? null : String(r.tenant_id),
  name: String(r.name),
  kind: String(r.kind) as Role["kind"],
  permissions: JSON.parse(String(r.permissions)) as Role["permissions"],
});
export class D1RoleRepository implements RoleRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findRoleById(tenantId: string | null, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,name,kind,permissions FROM role WHERE id=? AND tenant_id IS ?",
      )
      .bind(id, tenantId)
      .first();
    return row === null ? null : map(row);
  }
  async listRoles(tenantId: string | null) {
    const rows = await this.database
      .prepare(
        "SELECT id,tenant_id,name,kind,permissions FROM role WHERE tenant_id IS ? ORDER BY id",
      )
      .bind(tenantId)
      .all();
    return rows.results.map(map);
  }
  async saveRole(role: Role) {
    await this.database
      .prepare(
        "INSERT INTO role (id,tenant_id,name,kind,permissions) VALUES (?,?,?,?,?)",
      )
      .bind(
        role.id,
        role.tenantId,
        role.name,
        role.kind,
        JSON.stringify(role.permissions),
      )
      .run();
  }
  async updateRole(role: Role) {
    await this.database
      .prepare(
        "UPDATE role SET name=?,kind=?,permissions=? WHERE id=? AND tenant_id IS ?",
      )
      .bind(
        role.name,
        role.kind,
        JSON.stringify(role.permissions),
        role.id,
        role.tenantId,
      )
      .run();
  }
  async deleteRole(tenantId: string, id: string) {
    await this.database
      .prepare("DELETE FROM role WHERE id=? AND tenant_id=?")
      .bind(id, tenantId)
      .run();
  }
  async isRoleAssigned(roleId: string) {
    const row = await this.database
      .prepare(
        "SELECT COUNT(*) AS total FROM user_role ur JOIN role r ON r.id=ur.role_id WHERE ur.role_id=? AND r.id=?",
      )
      .bind(roleId, roleId)
      .first<{ total: number }>();
    return Number(row?.total ?? 0) > 0;
  }
}
