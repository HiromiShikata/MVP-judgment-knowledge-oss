import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { OidcLoginAttempt } from "../../domain/entity/OidcLoginAttempt.js";
import type { TenantOidcConnection } from "../../domain/entity/TenantOidcConnection.js";
import type {
  D1DatabaseLike,
  D1Statement,
} from "./D1JudgmentCaseRepository.js";
import { D1OidcLoginAttemptRepository } from "./D1OidcLoginAttemptRepository.js";
import { D1TenantOidcConnectionRepository } from "./D1TenantOidcConnectionRepository.js";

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
    "INSERT INTO tenant (id, name) VALUES ('tenant-a', 'テナントA');",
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

const connection: TenantOidcConnection = {
  tenantId: "tenant-a",
  issuer: "https://idp.example.test",
  clientId: "client-a",
  encryptedClientSecret: "encrypted-1",
  enabled: true,
};

const attempt = (stateHash: string, expiresAt: string): OidcLoginAttempt => ({
  stateHash,
  tenantId: "tenant-a",
  nonce: "nonce-1",
  codeVerifier: "verifier-1",
  expiresAt: new Date(expiresAt),
});

describe("D1TenantOidcConnectionRepository", () => {
  it.each<{
    name: string;
    first: TenantOidcConnection;
    second: TenantOidcConnection;
  }>([
    {
      name: "an enabled connection replaced by a disabled one with a new secret",
      first: connection,
      second: {
        ...connection,
        clientId: "client-b",
        encryptedClientSecret: "encrypted-2",
        enabled: false,
      },
    },
  ])("saves $name and finds the latest value", async ({ first, second }) => {
    const repository = new D1TenantOidcConnectionRepository(
      asD1Database(createSqliteDatabase()),
    );
    expect(await repository.findTenantOidcConnection("tenant-a")).toBeNull();
    await repository.saveTenantOidcConnection(first);
    expect(await repository.findTenantOidcConnection("tenant-a")).toEqual(
      first,
    );
    await repository.saveTenantOidcConnection(second);
    expect(await repository.findTenantOidcConnection("tenant-a")).toEqual(
      second,
    );
  });

  it("deletes the connection of the tenant", async () => {
    const repository = new D1TenantOidcConnectionRepository(
      asD1Database(createSqliteDatabase()),
    );
    await repository.saveTenantOidcConnection(connection);
    await repository.deleteTenantOidcConnection("tenant-a");
    expect(await repository.findTenantOidcConnection("tenant-a")).toBeNull();
  });
});

describe("D1OidcLoginAttemptRepository", () => {
  it("returns the saved attempt by its state hash", async () => {
    const repository = new D1OidcLoginAttemptRepository(
      asD1Database(createSqliteDatabase()),
    );
    const saved = attempt("hash-1", "2026-03-01T00:10:00.000Z");
    await repository.saveOidcLoginAttempt(saved);
    expect(await repository.findOidcLoginAttemptByStateHash("hash-1")).toEqual(
      saved,
    );
  });

  it.each([
    {
      name: "a live attempt",
      now: "2026-03-01T00:05:00.000Z",
      expected: true,
    },
    {
      name: "an attempt at its expiry instant",
      now: "2026-03-01T00:10:00.000Z",
      expected: false,
    },
    {
      name: "an attempt after its expiry",
      now: "2026-03-01T00:11:00.000Z",
      expected: false,
    },
  ])("consumes $name only while it is live", async ({ now, expected }) => {
    const repository = new D1OidcLoginAttemptRepository(
      asD1Database(createSqliteDatabase()),
    );
    await repository.saveOidcLoginAttempt(
      attempt("hash-1", "2026-03-01T00:10:00.000Z"),
    );
    const consumed = await repository.consumeOidcLoginAttempt(
      "hash-1",
      new Date(now),
    );
    expect(consumed !== null).toBe(expected);
  });

  it("consumes an attempt once, even when two consumptions run in parallel", async () => {
    const repository = new D1OidcLoginAttemptRepository(
      asD1Database(createSqliteDatabase()),
    );
    await repository.saveOidcLoginAttempt(
      attempt("hash-1", "2026-03-01T00:10:00.000Z"),
    );
    const now = new Date("2026-03-01T00:05:00.000Z");
    const results = await Promise.all([
      repository.consumeOidcLoginAttempt("hash-1", now),
      repository.consumeOidcLoginAttempt("hash-1", now),
    ]);
    expect(results.filter((result) => result !== null)).toHaveLength(1);
    expect(
      await repository.findOidcLoginAttemptByStateHash("hash-1"),
    ).toBeNull();
  });
});
