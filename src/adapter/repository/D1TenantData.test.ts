import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";
import {
  D1TenantData,
  tenantExcludedTables,
  tenantTablePlans,
} from "./D1TenantData.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  database.exec(migrationSql("0001_init.sql"));
  database.exec(migrationSql("0002_runtime.sql"));
  database.exec(migrationSql("0003_attachments.sql"));
  database.exec(migrationSql("0003_paid_saas.sql"));
  return database;
};

const toStatement = (
  database: DatabaseSync,
  sql: string,
  parameters: unknown[] = [],
): D1Statement => ({
  bind(...values: unknown[]) {
    return toStatement(database, sql, values);
  },
  async all<T = Record<string, unknown>>() {
    return {
      results: database.prepare(sql).all(...(parameters as never[])) as T[],
    };
  },
  async first<T = Record<string, unknown>>() {
    return (database.prepare(sql).get(...(parameters as never[])) as T) ?? null;
  },
  async run() {
    database.prepare(sql).run(...(parameters as never[]));
    return { success: true };
  },
});

const asD1Database = (database: DatabaseSync): D1DatabaseLike => ({
  prepare(sql: string) {
    return toStatement(database, sql);
  },
  async batch(statements: D1Statement[]) {
    database.exec("BEGIN");
    try {
      const results: unknown[] = [];
      for (const statement of statements) results.push(await statement.run());
      database.exec("COMMIT");
      return results;
    } catch (error) {
      database.exec("ROLLBACK");
      throw error;
    }
  },
});

const seedTwoTenants = (database: DatabaseSync): void => {
  database.exec(`
    INSERT INTO tenant (id, name, allowed_email_domain) VALUES ('tenant-1', 'Tenant One', 'one.example.test'), ('tenant-2', 'Tenant Two', NULL);
    INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-owner-1', 'tenant-1', 'Owner', 'owner', '["manageUsers"]'), ('role-owner-2', 'tenant-2', 'Owner', 'owner', '["manageUsers"]');
    INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES
      ('user-1', 'tenant-1', 'owner@one.example.test', 'Owner One', 'PASSWORD_HASH_SECRET', 'active'),
      ('user-2', 'tenant-2', 'owner@two.example.test', 'Owner Two', 'PASSWORD_HASH_OTHER', 'active');
    INSERT INTO user_role (user_id, role_id) VALUES ('user-1', 'role-owner-1'), ('user-2', 'role-owner-2');
    INSERT INTO organization (id, tenant_id, name) VALUES ('org-1', 'tenant-1', 'Org One'), ('org-2', 'tenant-2', 'Org Two');
    INSERT INTO user_organization (user_id, organization_id) VALUES ('user-1', 'org-1'), ('user-2', 'org-2');
    INSERT INTO user_viewable_organization (user_id, organization_id) VALUES ('user-1', 'org-1'), ('user-2', 'org-2');
    INSERT INTO decider (id, tenant_id, organization_id, name) VALUES ('decider-1', 'tenant-1', 'org-1', 'Decider One');
    INSERT INTO judgment_criterion (id, tenant_id, name) VALUES ('criterion-1', 'tenant-1', 'Criterion One');
    INSERT INTO document (id, tenant_id, issue_number, title, url, page_count, kind, status) VALUES
      ('document-1', 'tenant-1', 1, 'Doc One', NULL, 1, 'pdf', 'registered'),
      ('document-2', 'tenant-2', 1, 'Doc Two', NULL, 1, 'pdf', 'registered');
    INSERT INTO uploaded_file (document_id, bytes) VALUES ('document-1', x'00'), ('document-2', x'01');
    INSERT INTO judgment_case (id, tenant_id, document_id, issue_number, article_title, pdf_page, printed_page, situation, decision, reason, quote)
      VALUES ('case-1', 'tenant-1', 'document-1', 1, 'Case One', 1, 1, 'situation', 'decision', 'reason', 'quote');
    INSERT INTO judgment_case_decider (judgment_case_id, decider_id) VALUES ('case-1', 'decider-1');
    INSERT INTO judgment_case_criterion (judgment_case_id, criterion_id) VALUES ('case-1', 'criterion-1');
    INSERT INTO consultation (id, tenant_id, situation, asker_id, created_at, recorded_judgment_case_id)
      VALUES ('consultation-1', 'tenant-1', 'situation', 'user-1', '2026-12-27T00:00:00Z', 'case-1');
    INSERT INTO consultation_judgment_case (consultation_id, judgment_case_id, rank) VALUES ('consultation-1', 'case-1', 1);
    INSERT INTO session (token_hash, user_id, tenant_id, expires_at) VALUES ('SESSION_TOKEN_HASH_SECRET', 'user-1', 'tenant-1', '2027-01-01T00:00:00Z');
    INSERT INTO signup_request (id, email, token_hash, expires_at, consumed_at) VALUES ('signup-1', 'owner@one.example.test', 'SIGNUP_TOKEN_HASH_SECRET', '2026-12-30T00:00:00Z', '2026-12-28T00:00:00Z');
    INSERT INTO terms_agreement (id, tenant_id, user_id, terms_of_service_version, privacy_policy_version, agreed_at)
      VALUES ('terms-1', 'tenant-1', 'user-1', 'v1', 'v1', '2026-12-27T00:00:00Z');
    INSERT INTO tenant_subscription (tenant_id, plan_code, status, cancel_at_period_end, ended_at)
      VALUES ('tenant-1', 'standard', 'ended', 0, '2026-12-01T00:00:00Z'), ('tenant-2', 'standard', 'active', 0, NULL);
    INSERT INTO tenant_usage_period (tenant_id, period_start) VALUES ('tenant-1', '2026-12-01T00:00:00Z');
    INSERT INTO password_reset_request (id, user_id, token_hash, expires_at) VALUES ('reset-1', 'user-1', 'RESET_TOKEN_HASH_SECRET', '2026-12-28T01:00:00Z');
    INSERT INTO user_totp_factor (user_id, encrypted_secret, recovery_code_hashes, failed_attempt_count)
      VALUES ('user-1', 'ENCRYPTED_TOTP_SECRET', '["RECOVERY_CODE_HASH_SECRET"]', 0);
    INSERT INTO login_challenge (id, user_id, tenant_id, token_hash, expires_at, purpose)
      VALUES ('challenge-1', 'user-1', 'tenant-1', 'CHALLENGE_TOKEN_HASH_SECRET', '2026-12-28T00:10:00Z', 'totp');
    INSERT INTO tenant_oidc_connection (tenant_id, issuer, client_id, encrypted_client_secret, enabled)
      VALUES ('tenant-1', 'https://issuer.example.test', 'client-1', 'ENCRYPTED_OIDC_SECRET', 1);
    INSERT INTO oidc_login_attempt (state_hash, tenant_id, nonce, code_verifier, expires_at)
      VALUES ('OIDC_STATE_HASH_SECRET', 'tenant-1', 'OIDC_NONCE_SECRET', 'OIDC_VERIFIER_SECRET', '2026-12-28T00:10:00Z');
    INSERT INTO audit_log_entry (id, tenant_id, actor_user_id, actor_email, action, target_type, target_id, occurred_at, ip_address)
      VALUES ('audit-1', 'tenant-1', 'user-1', 'owner@one.example.test', 'login', 'user', 'user-1', '2026-12-27T00:00:00Z', '203.0.113.1'),
             ('audit-2', 'tenant-2', 'user-2', 'owner@two.example.test', 'login', 'user', 'user-2', '2026-12-27T00:00:00Z', '203.0.113.2');
  `);
};

const countRows = (
  database: DatabaseSync,
  table: string,
  tenantId: string,
): number => {
  const plan = tenantTablePlans.find((item) => item.table === table);
  if (!plan) throw new Error(`no plan for ${table}`);
  const row = database
    .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE ${plan.scope}`)
    .get(tenantId) as { count: number };
  return row.count;
};

describe("D1TenantData", () => {
  it("covers every table of the migrations for export and deletion, and excludes only the non-tenant tables", () => {
    const database = createSqliteDatabase();
    const tables = (
      database
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map((row) => row.name);
    const handled = [
      ...tenantTablePlans.map((plan) => plan.table),
      ...tenantExcludedTables,
    ].sort();
    expect(tables).toEqual(handled);
    expect(new Set(handled).size).toBe(handled.length);
  });

  it("exports only tenant rows and never a password hash, token hash, encrypted secret or recovery-code hash", async () => {
    const database = createSqliteDatabase();
    seedTwoTenants(database);
    const exported = await new D1TenantData(asD1Database(database)).exportAll(
      "tenant-1",
    );
    const json = JSON.stringify(exported);
    expect(Object.keys(exported).sort()).toEqual(
      tenantTablePlans.map((plan) => plan.table).sort(),
    );
    expect(json).toContain("owner@one.example.test");
    expect(json).toContain("document-1");
    for (const secret of [
      "PASSWORD_HASH_SECRET",
      "SESSION_TOKEN_HASH_SECRET",
      "SIGNUP_TOKEN_HASH_SECRET",
      "RESET_TOKEN_HASH_SECRET",
      "ENCRYPTED_TOTP_SECRET",
      "RECOVERY_CODE_HASH_SECRET",
      "CHALLENGE_TOKEN_HASH_SECRET",
      "ENCRYPTED_OIDC_SECRET",
      "OIDC_STATE_HASH_SECRET",
      "OIDC_NONCE_SECRET",
      "OIDC_VERIFIER_SECRET",
    ])
      expect(json).not.toContain(secret);
    for (const otherTenantValue of [
      "owner@two.example.test",
      "document-2",
      "Tenant Two",
      "PASSWORD_HASH_OTHER",
    ])
      expect(json).not.toContain(otherTenantValue);
  });

  it("exports the attachment rows of the tenant without the storage key, and deletes them with the tenant", async () => {
    const database = createSqliteDatabase();
    seedTwoTenants(database);
    database.exec(`
      INSERT INTO consultation_attachment (id, tenant_id, consultation_id, judgment_case_id, kind, file_name, media_type, byte_size, storage_key, created_at)
        VALUES ('attachment-1', 'tenant-1', 'consultation-1', NULL, 'csv', 'attachment-one.csv', 'text/csv', 10, 'attachments/tenant-1/attachment-1', '2026-01-05T00:00:00Z');
    `);
    const tenantData = new D1TenantData(asD1Database(database));
    const exported = await tenantData.exportAll("tenant-1");
    expect(exported.consultation_attachment).toEqual([
      expect.objectContaining({
        id: "attachment-1",
        file_name: "attachment-one.csv",
      }),
    ]);
    expect(JSON.stringify(exported)).not.toContain("attachments/tenant-1");
    await tenantData.deleteAll("tenant-1");
    expect(countRows(database, "consultation_attachment", "tenant-1")).toBe(0);
  });

  it("deletes every row of the tenant, the tenant and its subscription included, in one batch and leaves the other tenant intact", async () => {
    const database = createSqliteDatabase();
    seedTwoTenants(database);
    await new D1TenantData(asD1Database(database)).deleteAll("tenant-1");
    for (const plan of tenantTablePlans)
      expect(countRows(database, plan.table, "tenant-1")).toBe(0);
    expect(countRows(database, "user_account", "tenant-2")).toBe(1);
    expect(countRows(database, "document", "tenant-2")).toBe(1);
    expect(countRows(database, "audit_log_entry", "tenant-2")).toBe(1);
    expect(countRows(database, "tenant", "tenant-2")).toBe(1);
  });
});
