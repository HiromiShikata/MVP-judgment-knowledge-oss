import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { AuditLogEntry } from "../../domain/entity/AuditLogEntry.js";
import { D1AuditLogEntryRepository } from "./D1AuditLogEntryRepository.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  for (const name of [
    "0001_init.sql",
    "0002_runtime.sql",
    "0003_paid_saas.sql",
    "0004_pending_subscription_plan.sql",
    "0005_subscription_state_observed_at.sql",
  ])
    database.exec(migrationSql(name));
  database.exec(
    "INSERT INTO tenant (id, name, login_methods, allowed_email_domain, totp_required) VALUES ('tenant-a', 'A', '[\"password\"]', NULL, 0)",
  );
  database.exec(
    "INSERT INTO tenant (id, name, login_methods, allowed_email_domain, totp_required) VALUES ('tenant-b', 'B', '[\"password\"]', NULL, 0)",
  );
  database.exec(
    "INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-1', 'tenant-a', 'owner@example.test', 'Owner', 'hash', 'active')",
  );
  return database;
};

const asD1Database = (database: DatabaseSync): D1DatabaseLike => ({
  prepare(sql: string) {
    const statement = database.prepare(sql);
    let parameters: (string | number | null)[] = [];
    const bound = {
      bind(...values: (string | number | null)[]) {
        parameters = values;
        return bound;
      },
      async all() {
        return {
          results: statement.all(...parameters) as Record<string, unknown>[],
        };
      },
      async first() {
        return (
          (statement.get(...parameters) as
            | Record<string, unknown>
            | undefined) ?? null
        );
      },
      async run() {
        const result = statement.run(...parameters);
        return { success: true, meta: { changes: Number(result.changes) } };
      },
    };
    return bound as unknown as D1Statement;
  },
});

const entry = (
  id: string,
  occurredAt: string,
  overrides: Partial<AuditLogEntry> = {},
): AuditLogEntry => ({
  id,
  tenantId: "tenant-a",
  actorUserId: null,
  actorEmail: "owner@example.test",
  action: "login",
  targetType: "user",
  targetId: "user-1",
  occurredAt: new Date(occurredAt),
  ipAddress: "203.0.113.7",
  ...overrides,
});

describe("D1AuditLogEntryRepository against the D1 schema migrations", () => {
  it("stores an entry and reads it back with every field", async () => {
    const database = createSqliteDatabase();
    const repository = new D1AuditLogEntryRepository(asD1Database(database));
    const stored = entry("entry-1", "2026-03-01T00:00:01.000Z", {
      actorUserId: "user-1",
      targetId: null,
      ipAddress: null,
    });
    await repository.saveAuditLogEntry(stored);
    expect(
      await repository.listAuditLogEntries({
        tenantId: "tenant-a",
        before: null,
        limit: 10,
      }),
    ).toEqual([stored]);
  });

  it("lists newest first, only the own tenant, and pages with before", async () => {
    const database = createSqliteDatabase();
    const repository = new D1AuditLogEntryRepository(asD1Database(database));
    await repository.saveAuditLogEntry(entry("e1", "2026-03-01T00:00:01.000Z"));
    await repository.saveAuditLogEntry(entry("e2", "2026-03-01T00:00:02.000Z"));
    await repository.saveAuditLogEntry(entry("e3", "2026-03-01T00:00:03.000Z"));
    await repository.saveAuditLogEntry(
      entry("other", "2026-03-01T00:00:04.000Z", { tenantId: "tenant-b" }),
    );
    const firstPage = await repository.listAuditLogEntries({
      tenantId: "tenant-a",
      before: null,
      limit: 2,
    });
    expect(firstPage.map((item) => item.id)).toEqual(["e3", "e2"]);
    const secondPage = await repository.listAuditLogEntries({
      tenantId: "tenant-a",
      before: firstPage[1].occurredAt,
      limit: 2,
    });
    expect(secondPage.map((item) => item.id)).toEqual(["e1"]);
  });

  it("rejects a second entry with the same id, so no entry is overwritten", async () => {
    const database = createSqliteDatabase();
    const repository = new D1AuditLogEntryRepository(asD1Database(database));
    await repository.saveAuditLogEntry(
      entry("same", "2026-03-01T00:00:01.000Z"),
    );
    await expect(
      repository.saveAuditLogEntry(
        entry("same", "2026-03-01T00:00:02.000Z", { action: "tenantSettings" }),
      ),
    ).rejects.toThrow();
    const rows = await repository.listAuditLogEntries({
      tenantId: "tenant-a",
      before: null,
      limit: 10,
    });
    expect(rows.map((item) => item.action)).toEqual(["login"]);
  });
});

describe("listAuditLogTargetNames", () => {
  const seedTwoTenants = () => {
    const database = createSqliteDatabase();
    database.exec(
      "INSERT INTO user_account (id, tenant_id, email, name, password_hash, status) VALUES ('user-b', 'tenant-b', 'other@example.test', 'Tenant B User', 'hash', 'active')",
    );
    database.exec(
      "INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-a', 'tenant-a', 'Role A', 'custom', '[]')",
    );
    database.exec(
      "INSERT INTO role (id, tenant_id, name, kind, permissions) VALUES ('role-b', 'tenant-b', 'Role B', 'custom', '[]')",
    );
    database.exec(
      "INSERT INTO organization (id, tenant_id, name) VALUES ('org-a', 'tenant-a', 'Org A')",
    );
    database.exec(
      "INSERT INTO organization (id, tenant_id, name) VALUES ('org-b', 'tenant-b', 'Org B')",
    );
    database.exec(
      "INSERT INTO document (id, tenant_id, issue_number, title, url, page_count) VALUES ('doc-a', 'tenant-a', 1, 'Document A', NULL, 1)",
    );
    database.exec(
      "INSERT INTO document (id, tenant_id, issue_number, title, url, page_count) VALUES ('doc-b', 'tenant-b', 2, 'Document B', NULL, 1)",
    );
    return new D1AuditLogEntryRepository(asD1Database(database));
  };

  it.each([
    {
      kind: "user" as const,
      ids: ["user-1", "user-b"],
      expected: [{ id: "user-1", name: "Owner" }],
    },
    {
      kind: "role" as const,
      ids: ["role-a", "role-b"],
      expected: [{ id: "role-a", name: "Role A" }],
    },
    {
      kind: "organization" as const,
      ids: ["org-a", "org-b", "org-missing"],
      expected: [{ id: "org-a", name: "Org A" }],
    },
    {
      kind: "document" as const,
      ids: ["doc-a", "doc-b"],
      expected: [{ id: "doc-a", name: "Document A" }],
    },
  ])(
    "returns only the names of the $kind targets of the asking tenant",
    async ({ kind, ids, expected }) => {
      const repository = seedTwoTenants();
      const names = await repository.listAuditLogTargetNames({
        tenantId: "tenant-a",
        kind,
        ids,
      });
      expect(names).toEqual(expected);
    },
  );

  it("returns nothing for an empty id list and never another tenant's name", async () => {
    const repository = seedTwoTenants();
    expect(
      await repository.listAuditLogTargetNames({
        tenantId: "tenant-a",
        kind: "user",
        ids: [],
      }),
    ).toEqual([]);
    expect(
      await repository.listAuditLogTargetNames({
        tenantId: "tenant-b",
        kind: "organization",
        ids: ["org-a"],
      }),
    ).toEqual([]);
  });
});
