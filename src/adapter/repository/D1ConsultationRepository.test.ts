import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import type { ConsultationListInput } from "../../domain/usecase/adapter-interface/repository/ConsultationRepository.js";
import { D1ConsultationRepository } from "./D1ConsultationRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const migrationSql = (name: string): string =>
  readFileSync(new URL(`../../../migrations/${name}`, import.meta.url), "utf8");

const createSqliteDatabase = (): DatabaseSync => {
  const database = new DatabaseSync(":memory:");
  database.exec(migrationSql("0001_init.sql"));
  database.exec(migrationSql("0002_runtime.sql"));
  database.exec(migrationSql("0003_attachments.sql"));
  database.exec(migrationSql("0004_consultation_similarity.sql"));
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

const seedTenantWithConsultations = (database: DatabaseSync): void => {
  database.exec(`
    INSERT INTO tenant (id, name) VALUES ('tenant-1', 'Tenant One');
    INSERT INTO user_account (id, tenant_id, email, name, password_hash, status)
      VALUES ('user-1', 'tenant-1', 'asker@example.test', 'Asker', 'hash', 'active');
    INSERT INTO document (id, tenant_id, issue_number, title, url, page_count)
      VALUES ('document-1', 'tenant-1', 1, 'Sample', 'https://example.test/sample.pdf', 1);
    INSERT INTO judgment_case (id, tenant_id, document_id, issue_number, article_title, pdf_page, printed_page, situation, decision, reason, quote)
      VALUES ('case-1', 'tenant-1', 'document-1', 1, 'Sample case', 1, 1, 'sample situation', 'sample decision', 'sample reason', 'sample quote');
    INSERT INTO consultation (id, tenant_id, situation, asker_id, created_at, recorded_judgment_case_id)
      VALUES ('consultation-recorded', 'tenant-1', 'pressure reading is unstable', 'user-1', '2026-12-27T00:00:00Z', 'case-1');
    INSERT INTO consultation (id, tenant_id, situation, asker_id, created_at, recorded_judgment_case_id)
      VALUES ('consultation-open', 'tenant-1', 'valve is leaking', 'user-1', '2026-12-27T01:00:00Z', NULL);
  `);
};

const listInput = (
  overrides: Partial<ConsultationListInput>,
): ConsultationListInput => ({
  tenantId: "tenant-1",
  askerId: "user-1",
  organizationIds: [],
  organizationScope: false,
  status: null,
  query: "",
  limit: 20,
  offset: 0,
  ...overrides,
});

describe("D1ConsultationRepository.listConsultations against the D1 schema migrations", () => {
  it.each([
    {
      name: "empty query, no status",
      input: {},
      expectedIds: ["consultation-open", "consultation-recorded"],
    },
    {
      name: "free-text query matching the consultation situation",
      input: { query: "pressure" },
      expectedIds: ["consultation-recorded"],
    },
    {
      name: "free-text query with recorded status (joins judgment_case)",
      input: { query: "pressure", status: "recorded" as const },
      expectedIds: ["consultation-recorded"],
    },
    {
      name: "unrecorded status with a query",
      input: { query: "valve", status: "unrecorded" as const },
      expectedIds: ["consultation-open"],
    },
  ])(
    "returns the expected consultations for $name",
    async ({ input, expectedIds }) => {
      const database = createSqliteDatabase();
      seedTenantWithConsultations(database);
      const repository = new D1ConsultationRepository(asD1Database(database));

      const page = await repository.listConsultations(listInput(input));

      expect(page.items.map((item) => item.id).sort()).toEqual(
        [...expectedIds].sort(),
      );
    },
  );

  it("persists and returns similarity for every ranked consultation match", async () => {
    const database = createSqliteDatabase();
    seedTenantWithConsultations(database);
    database.exec(
      "INSERT INTO consultation_judgment_case (consultation_id, judgment_case_id, rank, similarity) VALUES ('consultation-open', 'case-1', 1, '同じ判断軸')",
    );
    const repository = new D1ConsultationRepository(asD1Database(database));
    const consultation = (await repository.findConsultationById(
      "tenant-1",
      "consultation-open",
    )) as unknown as { matches?: unknown } | null;
    expect(consultation?.matches).toEqual([
      { judgmentCaseId: "case-1", similarity: "同じ判断軸" },
    ]);
  });
});
