import type { Tenant } from "../../domain/entity/Tenant.js";
import type { TenantRepository } from "../../domain/usecase/adapter-interface/repository/TenantRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const map = (r: Record<string, unknown>): Tenant => ({
  id: String(r.id),
  name: String(r.name),
  loginMethods: JSON.parse(String(r.login_methods)) as Tenant["loginMethods"],
  allowedEmailDomain:
    r.allowed_email_domain === null ? null : String(r.allowed_email_domain),
  totpRequired: Number(r.totp_required) === 1,
});
export class D1TenantRepository implements TenantRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  async findTenantById(id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,name,login_methods,allowed_email_domain,totp_required FROM tenant WHERE id=?",
      )
      .bind(id)
      .first();
    return row === null ? null : map(row);
  }
  async listTenants() {
    const rows = await this.database
      .prepare(
        "SELECT id,name,login_methods,allowed_email_domain,totp_required FROM tenant ORDER BY id",
      )
      .bind()
      .all();
    return rows.results.map(map);
  }
  async saveTenant(tenant: Tenant) {
    await this.database
      .prepare(
        "INSERT INTO tenant (id,name,login_methods,allowed_email_domain,totp_required) VALUES (?,?,?,?,?)",
      )
      .bind(
        tenant.id,
        tenant.name,
        JSON.stringify(tenant.loginMethods),
        tenant.allowedEmailDomain,
        tenant.totpRequired ? 1 : 0,
      )
      .run();
  }
  async updateTenant(tenant: Tenant) {
    await this.database
      .prepare(
        "UPDATE tenant SET name=?,login_methods=?,allowed_email_domain=?,totp_required=? WHERE id=?",
      )
      .bind(
        tenant.name,
        JSON.stringify(tenant.loginMethods),
        tenant.allowedEmailDomain,
        tenant.totpRequired ? 1 : 0,
        tenant.id,
      )
      .run();
  }
}
