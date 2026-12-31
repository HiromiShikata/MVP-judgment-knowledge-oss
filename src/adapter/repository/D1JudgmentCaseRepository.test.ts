import { describe, expect, it } from "vitest";
import { D1JudgmentCaseRepository } from "./D1JudgmentCaseRepository.js";

type RecordedStatement = {
  sql: string;
  bindings: unknown[];
  first: () => Promise<Record<string, unknown> | null>;
  all: () => Promise<{ results: Record<string, unknown>[] }>;
  run: () => Promise<{ success: boolean }>;
};

const createRecordingDatabase = (
  rows: Record<string, unknown>[],
): {
  database: { prepare: (sql: string) => RecordedStatement };
  statements: RecordedStatement[];
} => {
  const statements: RecordedStatement[] = [];
  return {
    statements,
    database: {
      prepare(sql: string) {
        const statement: RecordedStatement = {
          sql,
          bindings: [],
          first: async () => rows[0] ?? null,
          all: async () => ({ results: rows }),
          run: async () => ({ success: true }),
        };
        statements.push(statement);
        return {
          ...statement,
          bind(...bindings: unknown[]) {
            statement.bindings = bindings;
            return statement;
          },
        } as RecordedStatement;
      },
    },
  };
};

describe("D1JudgmentCaseRepository", () => {
  it("binds the tenant and maps rows returned by the list query", async () => {
    const recording = createRecordingDatabase([
      {
        id: "case-1",
        situation: "状況",
        decision: "判断",
        reason: "理由",
        quote: "引用",
        pdf_page: 2,
        decided_on: "2026-12-05",
        printed_page: null,
        criteria: "安全",
        deciders: "A",
      },
    ]);
    const repository = new D1JudgmentCaseRepository(recording.database);

    const result = await repository.listJudgmentCases("tenant-1");

    expect(recording.statements[0]?.bindings).toEqual(["tenant-1"]);
    expect(recording.statements[0]?.sql).toContain("judgment_case");
    expect(result).toEqual([
      {
        id: "case-1",
        situation: "状況",
        decision: "判断",
        reason: "理由",
        quote: "引用",
        pdfPage: 2,
        decidedOn: "2026-12-05",
        printedPage: null,
        criteria: ["安全"],
        deciders: ["A"],
      },
    ]);
  });
});
