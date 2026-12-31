import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { D1DocumentRepository } from "./D1DocumentRepository.js";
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
    "0006_extraction_started_at.sql",
    "0007_feature_flags.sql",
    "0008_document_registrant.sql",
  ])
    database.exec(migrationSql(migration));
  return database;
};

const asD1Database = (database: DatabaseSync): D1DatabaseLike => ({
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

const startedAt = new Date("2026-12-31T12:00:00.000Z");
const minutesBefore = (minutes: number, milliseconds = 0): string =>
  new Date(
    startedAt.getTime() - minutes * 60 * 1000 - milliseconds,
  ).toISOString();

describe("D1DocumentRepository.startDocumentExtraction", () => {
  it.each([
    {
      name: "registered document can start",
      status: "registered",
      extractionStartedAt: null,
      judgmentCount: 0,
      retryEmptyReview: false,
      started: true,
    },
    {
      name: "failed document can start",
      status: "failed",
      extractionStartedAt: null,
      judgmentCount: 0,
      retryEmptyReview: false,
      started: true,
    },
    {
      name: "extracting document older than the stale limit can restart",
      status: "extracting",
      extractionStartedAt: minutesBefore(10, 1000),
      judgmentCount: 0,
      retryEmptyReview: false,
      started: true,
    },
    {
      name: "extracting document exactly at the stale limit cannot restart",
      status: "extracting",
      extractionStartedAt: minutesBefore(10),
      judgmentCount: 0,
      retryEmptyReview: false,
      started: false,
    },
    {
      name: "recent extracting document cannot start",
      status: "extracting",
      extractionStartedAt: minutesBefore(9),
      judgmentCount: 0,
      retryEmptyReview: false,
      started: false,
    },
    {
      name: "extracted document cannot start",
      status: "extracted",
      extractionStartedAt: null,
      judgmentCount: 1,
      retryEmptyReview: true,
      started: false,
    },
    {
      name: "review document with no judgment restarts only when retry is allowed",
      status: "review",
      extractionStartedAt: null,
      judgmentCount: 0,
      retryEmptyReview: true,
      started: true,
    },
    {
      name: "review document with no judgment does not restart without retry",
      status: "review",
      extractionStartedAt: null,
      judgmentCount: 0,
      retryEmptyReview: false,
      started: false,
    },
    {
      name: "review document with judgments cannot restart",
      status: "review",
      extractionStartedAt: null,
      judgmentCount: 1,
      retryEmptyReview: true,
      started: false,
    },
  ])(
    "$name",
    async ({
      status,
      extractionStartedAt,
      judgmentCount,
      retryEmptyReview,
      started,
    }) => {
      const database = createSqliteDatabase();
      database.exec(
        "INSERT INTO tenant (id, name) VALUES ('tenant-1', 'Test tenant')",
      );
      database
        .prepare(
          "INSERT INTO document (id, tenant_id, title, kind, status, extraction_started_at) VALUES ('document-1', 'tenant-1', 'Sample document', 'url', ?, ?)",
        )
        .run(status, extractionStartedAt);
      for (let index = 0; index < judgmentCount; index += 1) {
        database
          .prepare(
            "INSERT INTO judgment_case (id, tenant_id, document_id, article_title, situation, decision, reason, quote) VALUES (?, 'tenant-1', 'document-1', 'Sample', 'Situation', 'Decision', 'Reason', 'Quote')",
          )
          .run(`judgment-${index}`);
      }
      const repository = new D1DocumentRepository(asD1Database(database));

      const result = await repository.startDocumentExtraction(
        "tenant-1",
        "document-1",
        startedAt,
        retryEmptyReview,
      );

      expect(result).toBe(started);
      const after = database
        .prepare("SELECT status FROM document WHERE id = 'document-1'")
        .get() as { status: string };
      expect(after.status).toBe(started ? "extracting" : status);
    },
  );
});
