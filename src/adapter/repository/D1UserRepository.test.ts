import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { User } from "../../domain/entity/User.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
import { D1UserRepository } from "./D1UserRepository.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  database.exec("PRAGMA foreign_keys = ON");
  database.exec(migrationSql("0001_init.sql"));
  database.exec(migrationSql("0002_runtime.sql"));
  return database;
};

const asD1Database = (database: DatabaseSync): D1DatabaseLike => ({
  prepare(sql: string) {
    const statement = database.prepare(sql);
    let parameters: unknown[] = [];
    const d1Statement = {
      bind(...values: unknown[]) {
        parameters = values;
        return d1Statement;
      },
      async all() {
        return {
          results: statement.all(...parameters) as Record<string, unknown>[],
        };
      },
      async first() {
        return (
          (statement.get(...parameters) as Record<string, unknown>) ?? null
        );
      },
      async run() {
        statement.run(...parameters);
        return { success: true };
      },
    };
    return d1Statement as unknown as ReturnType<D1DatabaseLike["prepare"]>;
  },
  async batch(statements) {
    for (const statement of statements) await statement.run();
    return [];
  },
});

const seedOrganizations = (database: DatabaseSync): void => {
  database.exec(`
    INSERT INTO tenant (id, name) VALUES ('sample', 'Sample Tenant');
    INSERT INTO tenant (id, name) VALUES ('other', 'Other Tenant');
    INSERT INTO organization (id, tenant_id, name) VALUES
      ('sample-organization', 'sample', 'Sample Organization');
    INSERT INTO organization (id, tenant_id, name) VALUES
      ('other-organization', 'other', 'Other Organization');
  `);
};

const user = (overrides: Partial<User>): User => ({
  id: "user-1",
  email: "user@example.test",
  name: "User",
  passwordHash: "hash",
  status: "active",
  tenantId: null,
  roleIds: [],
  organizationIds: ["sample-organization"],
  viewableOrganizationIds: ["sample-organization"],
  ...overrides,
});

const linkCount = (
  database: DatabaseSync,
  table: "user_organization" | "user_viewable_organization",
): number =>
  Number(
    (
      database
        .prepare(`SELECT COUNT(*) AS count FROM ${table} WHERE user_id=?`)
        .get("user-1") as { count: number }
    ).count,
  );

describe("D1UserRepository organization links", () => {
  it("saves both organization links for a SuperAdmin and returns them", async () => {
    const database = createSqliteDatabase();
    seedOrganizations(database);
    const repository = new D1UserRepository(asD1Database(database));

    await repository.saveUser(
      user({ tenantId: null, roleIds: ["role-superAdmin"] }),
    );

    expect(linkCount(database, "user_organization")).toBe(1);
    expect(linkCount(database, "user_viewable_organization")).toBe(1);
    await expect(
      repository.findUserById(null, "user-1"),
    ).resolves.toMatchObject({
      organizationIds: ["sample-organization"],
      viewableOrganizationIds: ["sample-organization"],
    });
  });

  it("links a SuperAdmin to organizations of any tenant", async () => {
    const database = createSqliteDatabase();
    seedOrganizations(database);
    const repository = new D1UserRepository(asD1Database(database));

    await repository.saveUser(
      user({
        tenantId: null,
        roleIds: ["role-superAdmin"],
        organizationIds: ["sample-organization", "other-organization"],
        viewableOrganizationIds: ["sample-organization", "other-organization"],
      }),
    );

    expect(linkCount(database, "user_organization")).toBe(2);
    expect(linkCount(database, "user_viewable_organization")).toBe(2);
  });

  it("links a tenantless user without the SuperAdmin role to no organization", async () => {
    const database = createSqliteDatabase();
    seedOrganizations(database);
    const repository = new D1UserRepository(asD1Database(database));
    const tenantlessUser = user({
      tenantId: null,
      roleIds: [],
      organizationIds: ["sample-organization", "other-organization"],
      viewableOrganizationIds: ["sample-organization", "other-organization"],
    });

    await repository.saveUser(tenantlessUser);
    await repository.updateUser(tenantlessUser);

    expect(linkCount(database, "user_organization")).toBe(0);
    expect(linkCount(database, "user_viewable_organization")).toBe(0);
    await expect(
      repository.findUserById(null, "user-1"),
    ).resolves.toMatchObject({
      organizationIds: [],
      viewableOrganizationIds: [],
    });
  });

  it("keeps both organization links when updating a SuperAdmin", async () => {
    const database = createSqliteDatabase();
    seedOrganizations(database);
    const repository = new D1UserRepository(asD1Database(database));
    const superAdmin = user({ tenantId: null, roleIds: ["role-superAdmin"] });

    await repository.saveUser(superAdmin);
    await repository.updateUser(superAdmin);

    expect(linkCount(database, "user_organization")).toBe(1);
    expect(linkCount(database, "user_viewable_organization")).toBe(1);
    await expect(
      repository.findUserById(null, "user-1"),
    ).resolves.toMatchObject({
      organizationIds: ["sample-organization"],
      viewableOrganizationIds: ["sample-organization"],
    });
  });

  it("keeps tenant organization checks for save and update", async () => {
    const database = createSqliteDatabase();
    seedOrganizations(database);
    const repository = new D1UserRepository(asD1Database(database));
    const tenantUser = user({
      tenantId: "sample",
      organizationIds: ["sample-organization", "other-organization"],
      viewableOrganizationIds: ["sample-organization", "other-organization"],
    });

    await repository.saveUser(tenantUser);
    expect(linkCount(database, "user_organization")).toBe(1);
    expect(linkCount(database, "user_viewable_organization")).toBe(1);
    await repository.updateUser(tenantUser);

    expect(linkCount(database, "user_organization")).toBe(1);
    expect(linkCount(database, "user_viewable_organization")).toBe(1);
    await expect(
      repository.findUserById("sample", "user-1"),
    ).resolves.toMatchObject({
      organizationIds: ["sample-organization"],
      viewableOrganizationIds: ["sample-organization"],
    });
    expect(
      database
        .prepare(
          "SELECT COUNT(*) AS count FROM user_organization WHERE user_id=? AND organization_id=?",
        )
        .get("user-1", "other-organization"),
    ).toEqual({ count: 0 });
    expect(
      database
        .prepare(
          "SELECT COUNT(*) AS count FROM user_viewable_organization WHERE user_id=? AND organization_id=?",
        )
        .get("user-1", "other-organization"),
    ).toEqual({ count: 0 });
  });
});
