import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { D1AiUsageRepository } from "./D1AiUsageRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  for (const migration of [
    "0001_init.sql",
    "0002_runtime.sql",
    "0003_attachments.sql",
    "0004_consultation_similarity.sql",
    "0005_ai_usage.sql",
  ])
    database.exec(migrationSql(migration));
  return database;
};

const asD1Database = (
  database: DatabaseSync,
  rejectFirstFirstCall = false,
): D1DatabaseLike => ({
  prepare(sql: string) {
    const statement = database.prepare(sql);
    let parameters: (string | number | null)[] = [];
    const run = {
      bind(...values: (string | number | null)[]) {
        parameters = values;
        return run;
      },
      async all() {
        return {
          results: statement.all(...parameters) as Record<string, unknown>[],
        };
      },
      async first() {
        if (rejectFirstFirstCall) {
          rejectFirstFirstCall = false;
          throw new Error("transient D1 failure");
        }
        return (
          (statement.get(...parameters) as Record<string, unknown>) ?? null
        );
      },
      async run() {
        statement.run(...parameters);
        return { success: true };
      },
    };
    return run as unknown as ReturnType<D1DatabaseLike["prepare"]>;
  },
});

describe("D1AiUsageRepository", () => {
  it("reserves exactly the daily limit under concurrent calls", async () => {
    const repository = new D1AiUsageRepository(
      asD1Database(createSqliteDatabase()),
    );
    const now = new Date("2026-12-30T12:00:00Z");
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        repository.reserve({ kind: "consultation", limit: 5, now }),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(5);
  });

  it("resets by UTC date and keeps consultation and extraction counts separate", async () => {
    const repository = new D1AiUsageRepository(
      asD1Database(createSqliteDatabase()),
    );
    expect(
      await repository.reserve({
        kind: "consultation",
        limit: 1,
        now: new Date("2026-12-30T23:59:59Z"),
      }),
    ).toBe(true);
    expect(
      await repository.reserve({
        kind: "consultation",
        limit: 1,
        now: new Date("2026-12-30T23:59:59Z"),
      }),
    ).toBe(false);
    expect(
      await repository.reserve({
        kind: "extraction",
        limit: 1,
        now: new Date("2026-12-30T23:59:59Z"),
      }),
    ).toBe(true);
    expect(
      await repository.reserve({
        kind: "consultation",
        limit: 1,
        now: new Date("2026-12-31T00:00:00Z"),
      }),
    ).toBe(true);
  });

  it("recovers after a transient D1 failure while reserving usage", async () => {
    const repository = new D1AiUsageRepository(
      asD1Database(createSqliteDatabase(), true),
    );
    const input = {
      kind: "consultation" as const,
      limit: 1,
      now: new Date("2026-12-30T12:00:00Z"),
    };

    await expect(repository.reserve(input)).rejects.toThrow(
      "transient D1 failure",
    );
    await expect(repository.reserve(input)).resolves.toBe(true);
    await expect(repository.reserve(input)).resolves.toBe(false);
  });
});
