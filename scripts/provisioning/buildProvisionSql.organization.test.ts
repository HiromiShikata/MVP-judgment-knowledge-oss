import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Pbkdf2PasswordHasher } from "../../src/adapter/security/Pbkdf2PasswordHasher.js";
import type { SeedJudgmentCaseFile } from "../../src/domain/seed/SeedJudgmentCaseFile.js";
import { buildProvisionSql } from "./buildProvisionSql.js";

const projectRoot = fileURLToPath(new URL("../..", import.meta.url));
const seedJudgmentCases: SeedJudgmentCaseFile[] = [
  {
    organization: "Seed Org",
    sourceTitle: "Source",
    sourceUrl: "https://example.test/source",
    date: "2026-01-01",
    situation: "Situation",
    decision: "Decision",
    reason: "Reason",
    criteria: ["Criterion"],
    quote: "Quote",
  },
  {
    organization: "Another Seed Org",
    sourceTitle: "Another Source",
    sourceUrl: "https://example.test/another-source",
    date: "2026-01-02",
    situation: "Another situation",
    decision: "Another decision",
    reason: "Another reason",
    criteria: ["Another criterion"],
    quote: "Another quote",
  },
];

const applyProvisionSql = async (organizationName?: string) => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  const migrationDirectory = `${projectRoot}/migrations`;
  const migrationFiles = (await readdir(migrationDirectory))
    .filter((file) => file.endsWith(".sql"))
    .sort();
  for (const migrationFile of migrationFiles) {
    const migration = await readFile(
      `${migrationDirectory}/${migrationFile}`,
      "utf8",
    );
    for (const statement of migration
      .split(";")
      .map((value) => value.trim())
      .filter(Boolean))
      database.exec(statement);
  }
  const sql = await buildProvisionSql(
    {
      tenantId: "tenant-a",
      tenantName: "Tenant A",
      superAdmin: {
        email: "admin@example.test",
        name: "Admin",
        password: "example-super-admin-password-1234",
      },
      owner: {
        email: "owner@example.test",
        name: "Owner",
        password: "example-owner-password-1234",
      },
      member: {
        email: "member@example.test",
        name: "Member",
        password: "example-member-password-1234",
      },
      organizationName,
    },
    seedJudgmentCases,
    new Pbkdf2PasswordHasher(1000),
  );
  for (const statement of sql
    .split(";")
    .map((value) => value.trim())
    .filter(Boolean))
    database.exec(statement);
  return database;
};

describe("provisioned organization SQL", () => {
  it("creates one organization and links all initial users to view it", async () => {
    const database = await applyProvisionSql("Test Org");

    expect(
      database
        .prepare(
          "SELECT id, name FROM organization WHERE tenant_id=? AND name=?",
        )
        .all("tenant-a", "Test Org"),
    ).toEqual([{ id: "org-tenant-a-Test Org", name: "Test Org" }]);
    for (const table of ["user_organization", "user_viewable_organization"]) {
      expect(
        database
          .prepare(
            `SELECT user_id, organization_id FROM ${table} WHERE organization_id=? ORDER BY user_id`,
          )
          .all("org-tenant-a-Test Org"),
      ).toEqual([
        { user_id: "user-member", organization_id: "org-tenant-a-Test Org" },
        {
          user_id: "user-owner-tenant-a",
          organization_id: "org-tenant-a-Test Org",
        },
        {
          user_id: "user-superAdmin",
          organization_id: "org-tenant-a-Test Org",
        },
      ]);
    }
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    database.close();
  });

  it("lets the member view seeded and provisioned organizations without joining seeded organizations", async () => {
    const database = await applyProvisionSql("Test Org");

    expect(
      database
        .prepare(
          "SELECT organization_id FROM user_viewable_organization WHERE user_id=? ORDER BY organization_id",
        )
        .all("user-member"),
    ).toEqual([
      { organization_id: "org-tenant-a-Another Seed Org" },
      { organization_id: "org-tenant-a-Seed Org" },
      { organization_id: "org-tenant-a-Test Org" },
    ]);
    expect(
      database
        .prepare(
          "SELECT organization_id FROM user_organization WHERE user_id=?",
        )
        .all("user-member"),
    ).toEqual([{ organization_id: "org-tenant-a-Test Org" }]);
    database.close();
  });

  it("does not create organization links without an organization name", async () => {
    const database = await applyProvisionSql();

    expect(
      database.prepare("SELECT COUNT(*) AS count FROM user_organization").get(),
    ).toEqual({ count: 0 });
    database.close();
  });
});
