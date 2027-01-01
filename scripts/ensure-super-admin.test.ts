import { describe, expect, it } from "vitest";
import {
  type SuperAdminPasswordHasher,
  superAdminSql,
  superAdminSqlFor,
} from "./ensure-super-admin.js";

const paidEnv = (email: string | undefined) => ({
  PAID_SAAS_ENABLED: "true",
  SUPER_ADMIN_EMAIL: email,
});

const recordingHasher = () => {
  const passwords: string[] = [];
  const hasher: SuperAdminPasswordHasher = {
    hash: async (password) => {
      passwords.push(password);
      return "salt.hash";
    },
  };
  return { passwords, hasher };
};

describe("superAdminSql", () => {
  it("creates the SuperAdmin role, user and grant without overwriting an existing user", () => {
    const sql = superAdminSql("admin@example.test", "salt.hash");

    expect(sql).toContain(
      `INSERT OR IGNORE INTO role (id,tenant_id,name,kind,permissions) VALUES ('role-superAdmin',NULL,'SuperAdmin','superAdmin','["manageTenants"]');`,
    );
    expect(sql).toContain(
      `SELECT 'user-superAdmin',NULL,'admin@example.test','SuperAdmin','salt.hash','active' WHERE NOT EXISTS (SELECT 1 FROM user_account WHERE id = 'user-superAdmin');`,
    );
    expect(sql).toContain(
      `INSERT OR IGNORE INTO user_role (user_id,role_id) VALUES ('user-superAdmin','role-superAdmin');`,
    );
    expect(sql).not.toMatch(/UPDATE|DELETE|REPLACE/);
  });

  it("escapes single quotes in the values it writes", () => {
    const sql = superAdminSql("admin@example.test", "it's.hash");

    expect(sql).toContain(`'it''s.hash'`);
  });
});

describe("superAdminSqlFor", () => {
  it("writes nothing and hashes nothing while the paid SaaS is off", async () => {
    const { passwords, hasher } = recordingHasher();

    expect(await superAdminSqlFor({ PAID_SAAS_ENABLED: "false" }, hasher)).toBe(
      "",
    );
    expect(passwords).toEqual([]);
  });

  it("refuses a SuperAdmin email that is not an address", async () => {
    const { hasher } = recordingHasher();

    await expect(
      superAdminSqlFor(paidEnv("admin.example.test"), hasher),
    ).rejects.toThrow("SUPER_ADMIN_EMAIL must be an email address");
  });

  it("hashes a fresh random password and never writes the password itself", async () => {
    const { passwords, hasher } = recordingHasher();

    const first = await superAdminSqlFor(paidEnv("admin@example.test"), hasher);
    const second = await superAdminSqlFor(
      paidEnv("admin@example.test"),
      hasher,
    );

    expect(passwords).toHaveLength(2);
    expect(passwords[0]).not.toBe(passwords[1]);
    expect(first).toContain("'admin@example.test'");
    expect(first).toContain("'salt.hash'");
    expect(first).not.toContain(passwords[0] ?? "");
    expect(second).not.toContain(passwords[0] ?? "");
  });
});
