import { describe, expect, it } from "vitest";
import { D1ConsultationAttachmentRepository } from "./D1ConsultationAttachmentRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

describe("D1ConsultationAttachmentRepository.listByJudgmentCases", () => {
  it("returns attachments for 201 cases without binding more than 100 parameters", async () => {
    const judgmentCaseIds = Array.from(
      { length: 201 },
      (_, index) => `judgment-case-${index + 1}`,
    );
    const preparedParameterCounts: number[] = [];
    const database: D1DatabaseLike = {
      prepare() {
        let parameters: (string | number | null)[] = [];
        const statement = {
          bind(...values: (string | number | null)[]) {
            preparedParameterCounts.push(values.length);
            if (values.length > 100)
              throw new Error("D1 parameter limit exceeded");
            parameters = values;
            return statement;
          },
          async all<T = Record<string, unknown>>() {
            return {
              results: parameters.slice(1).map(
                (judgmentCaseId) =>
                  ({
                    id: `attachment-${judgmentCaseId}`,
                    tenant_id: parameters[0],
                    consultation_id: `consultation-${judgmentCaseId}`,
                    judgment_case_id: judgmentCaseId,
                    kind: "csv",
                    file_name: `${judgmentCaseId}.csv`,
                    media_type: "text/csv",
                    byte_size: 10,
                    storage_key: `attachments/${judgmentCaseId}`,
                    created_at: "2026-12-01T00:00:00Z",
                  }) as T,
              ),
            };
          },
        };
        return statement as unknown as ReturnType<D1DatabaseLike["prepare"]>;
      },
    };

    const attachments = await new D1ConsultationAttachmentRepository(
      database,
    ).listByJudgmentCases("tenant-1", judgmentCaseIds);

    expect(attachments).toHaveLength(judgmentCaseIds.length);
    expect(attachments.map((item) => item.judgmentCaseId)).toEqual(
      judgmentCaseIds,
    );
    expect(Math.max(...preparedParameterCounts)).toBeLessThanOrEqual(100);
  });
});
