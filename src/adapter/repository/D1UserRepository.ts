import type { User } from "../../domain/entity/User.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";
import type { UserRepository } from "../../domain/usecase/adapter-interface/repository/UserRepository.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";
import { d1Changes } from "./d1Changes.js";

type UserRow = Record<string, unknown>;

const superAdminRoleId = "role-superAdmin";

const linkableOrganizationIds = (user: User, organizationIds: string[]) =>
  user.tenantId === null && !user.roleIds.includes(superAdminRoleId)
    ? []
    : organizationIds;

export class D1UserRepository implements UserRepository {
  constructor(private readonly database: D1DatabaseLike) {}
  private async map(row: UserRow): Promise<User> {
    const userId = String(row.id);
    const roles = await this.database
      .prepare(
        "SELECT role_id FROM user_role ur JOIN user_account u ON u.id=ur.user_id WHERE ur.user_id=? AND u.tenant_id IS ?",
      )
      .bind(userId, row.tenant_id)
      .all();
    const organizations = await this.database
      .prepare(
        "SELECT organization_id FROM user_organization uo JOIN user_account u ON u.id=uo.user_id WHERE uo.user_id=? AND u.tenant_id IS ?",
      )
      .bind(userId, row.tenant_id)
      .all();
    const visible = await this.database
      .prepare(
        "SELECT organization_id FROM user_viewable_organization uvo JOIN user_account u ON u.id=uvo.user_id WHERE uvo.user_id=? AND u.tenant_id IS ?",
      )
      .bind(userId, row.tenant_id)
      .all();
    return {
      id: userId,
      email: String(row.email),
      name: String(row.name),
      passwordHash: String(row.password_hash),
      status: String(row.status) as User["status"],
      tenantId: row.tenant_id === null ? null : String(row.tenant_id),
      roleIds: roles.results.map((item) => String(item.role_id)),
      organizationIds: organizations.results.map((item) =>
        String(item.organization_id),
      ),
      viewableOrganizationIds: visible.results.map((item) =>
        String(item.organization_id),
      ),
    };
  }
  async findUserById(tenantId: string | null, id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,email,name,password_hash,status FROM user_account WHERE id=? AND tenant_id IS ?",
      )
      .bind(id, tenantId)
      .first();
    return row === null ? null : this.map(row);
  }
  async findUserByEmail(email: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,email,name,password_hash,status FROM user_account WHERE email=?",
      )
      .bind(email)
      .first();
    return row === null ? null : this.map(row);
  }
  async findUserByIdInAnyTenant(id: string) {
    const row = await this.database
      .prepare(
        "SELECT id,tenant_id,email,name,password_hash,status FROM user_account WHERE id=?",
      )
      .bind(id)
      .first();
    return row === null ? null : this.map(row);
  }
  async countUsersByRole(tenantId: string, roleId: string): Promise<number> {
    const row = await this.database
      .prepare(
        "SELECT COUNT(*) AS total FROM user_role ur JOIN user_account u ON u.id=ur.user_id WHERE u.tenant_id=? AND ur.role_id=?",
      )
      .bind(tenantId, roleId)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  }

  async listUsers(
    tenantId: string,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<User>> {
    const filter =
      "tenant_id=? AND (?='' OR instr(lower(email), lower(?))>0 OR instr(lower(name), lower(?))>0)";
    const values = [tenantId, query, query, query];
    const rows = await this.database
      .prepare(
        `SELECT id,tenant_id,email,name,password_hash,status FROM user_account WHERE ${filter} ORDER BY email LIMIT ? OFFSET ?`,
      )
      .bind(...values, limit, offset)
      .all();
    const count = await this.database
      .prepare(`SELECT COUNT(*) AS total FROM user_account WHERE ${filter}`)
      .bind(...values)
      .first<{ total: number }>();
    return {
      items: await Promise.all(rows.results.map((row) => this.map(row))),
      total: Number(count?.total ?? 0),
    };
  }
  async saveUser(user: User) {
    await this.runUserStatements(this.userStatements(user, null));
  }
  async saveUserWithinLimit(user: User, userLimit: number): Promise<boolean> {
    const results = await this.runUserStatements(
      this.userStatements(user, userLimit),
    );
    return d1Changes(results[0]) === 1;
  }
  private async runUserStatements(
    statements: D1Statement[],
  ): Promise<unknown[]> {
    if (this.database.batch) return this.database.batch(statements);
    const results: unknown[] = [];
    for (const statement of statements) results.push(await statement.run());
    return results;
  }
  private userStatements(user: User, userLimit: number | null): D1Statement[] {
    const guard =
      userLimit === null
        ? ""
        : " AND EXISTS (SELECT 1 FROM user_account WHERE id = ?)";
    const guardValues = userLimit === null ? [] : [user.id];
    const insertUser =
      userLimit === null
        ? this.database
            .prepare(
              "INSERT INTO user_account (id,tenant_id,email,name,password_hash,status) VALUES (?,?,?,?,?,?)",
            )
            .bind(
              user.id,
              user.tenantId,
              user.email,
              user.name,
              user.passwordHash,
              user.status,
            )
        : this.database
            .prepare(
              "INSERT INTO user_account (id,tenant_id,email,name,password_hash,status) SELECT ?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM user_account WHERE tenant_id = ?) < ?",
            )
            .bind(
              user.id,
              user.tenantId,
              user.email,
              user.name,
              user.passwordHash,
              user.status,
              user.tenantId,
              userLimit,
            );
    return [
      insertUser,
      ...user.roleIds.map((id) =>
        this.database
          .prepare(
            `INSERT INTO user_role (user_id,role_id) SELECT ?,id FROM role WHERE id=? AND tenant_id IS ?${guard}`,
          )
          .bind(user.id, id, user.tenantId, ...guardValues),
      ),
      ...linkableOrganizationIds(user, user.organizationIds).map((id) =>
        this.database
          .prepare(
            `INSERT INTO user_organization (user_id,organization_id) SELECT ?,id FROM organization WHERE id=? AND (? IS NULL OR tenant_id=?)${guard}`,
          )
          .bind(user.id, id, user.tenantId, user.tenantId, ...guardValues),
      ),
      ...linkableOrganizationIds(user, user.viewableOrganizationIds).map((id) =>
        this.database
          .prepare(
            `INSERT INTO user_viewable_organization (user_id,organization_id) SELECT ?,id FROM organization WHERE id=? AND (? IS NULL OR tenant_id=?)${guard}`,
          )
          .bind(user.id, id, user.tenantId, user.tenantId, ...guardValues),
      ),
    ];
  }
  async updateUser(user: User) {
    const statements = [
      this.database
        .prepare(
          "UPDATE user_account SET email=?,name=?,password_hash=?,status=? WHERE id=? AND tenant_id IS ?",
        )
        .bind(
          user.email,
          user.name,
          user.passwordHash,
          user.status,
          user.id,
          user.tenantId,
        ),
      this.database
        .prepare("DELETE FROM user_role WHERE user_id=?")
        .bind(user.id),
      ...user.roleIds.map((id) =>
        this.database
          .prepare(
            "INSERT INTO user_role (user_id,role_id) SELECT ?,id FROM role WHERE id=? AND tenant_id IS ?",
          )
          .bind(user.id, id, user.tenantId),
      ),
      this.database
        .prepare("DELETE FROM user_organization WHERE user_id=?")
        .bind(user.id),
      ...linkableOrganizationIds(user, user.organizationIds).map((id) =>
        this.database
          .prepare(
            "INSERT INTO user_organization (user_id,organization_id) SELECT ?,id FROM organization WHERE id=? AND (? IS NULL OR tenant_id=?)",
          )
          .bind(user.id, id, user.tenantId, user.tenantId),
      ),
      this.database
        .prepare("DELETE FROM user_viewable_organization WHERE user_id=?")
        .bind(user.id),
      ...linkableOrganizationIds(user, user.viewableOrganizationIds).map((id) =>
        this.database
          .prepare(
            "INSERT INTO user_viewable_organization (user_id,organization_id) SELECT ?,id FROM organization WHERE id=? AND (? IS NULL OR tenant_id=?)",
          )
          .bind(user.id, id, user.tenantId, user.tenantId),
      ),
    ];
    if (this.database.batch) await this.database.batch(statements);
    else for (const statement of statements) await statement.run();
  }
  async deleteUser(user: User) {
    await this.database
      .prepare("DELETE FROM user_account WHERE id=? AND tenant_id IS ?")
      .bind(user.id, user.tenantId)
      .run();
  }
}
