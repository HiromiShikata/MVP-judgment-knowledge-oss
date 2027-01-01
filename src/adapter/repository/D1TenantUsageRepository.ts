import type { TenantUsagePeriod } from "../../domain/entity/TenantUsagePeriod.js";
import type {
  TenantUsageKind,
  TenantUsageRepository,
} from "../../domain/usecase/adapter-interface/repository/TenantUsageRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
import { d1Changes } from "./d1Changes.js";

const columnOf = (kind: TenantUsageKind) =>
  kind === "consultation" ? "consultation_count" : "document_extraction_count";

export class D1TenantUsageRepository implements TenantUsageRepository {
  constructor(private readonly database: D1DatabaseLike) {}

  async findTenantUsagePeriod(
    tenantId: string,
    periodStart: Date,
  ): Promise<TenantUsagePeriod | null> {
    const row = await this.database
      .prepare(
        "SELECT tenant_id, period_start, consultation_count, document_extraction_count FROM tenant_usage_period WHERE tenant_id = ? AND period_start = ?",
      )
      .bind(tenantId, periodStart.toISOString())
      .first<Record<string, unknown>>();
    if (!row) return null;
    return {
      tenantId: String(row.tenant_id),
      periodStart: new Date(String(row.period_start)),
      consultationCount: Number(row.consultation_count),
      documentExtractionCount: Number(row.document_extraction_count),
    };
  }

  async incrementIfBelow(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
    limit: number;
  }): Promise<boolean> {
    const column = columnOf(input.kind);
    const initialCounts = input.kind === "consultation" ? [1, 0] : [0, 1];
    const result = await this.database
      .prepare(
        `INSERT INTO tenant_usage_period (tenant_id, period_start, consultation_count, document_extraction_count) SELECT ?, ?, ?, ? WHERE ? > 0 ON CONFLICT (tenant_id, period_start) DO UPDATE SET ${column} = ${column} + 1 WHERE ${column} < ?`,
      )
      .bind(
        input.tenantId,
        input.periodStart.toISOString(),
        ...initialCounts,
        input.limit,
        input.limit,
      )
      .run();
    return d1Changes(result) === 1;
  }

  async decrement(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
  }): Promise<void> {
    const column = columnOf(input.kind);
    await this.database
      .prepare(
        `UPDATE tenant_usage_period SET ${column} = ${column} - 1 WHERE tenant_id = ? AND period_start = ? AND ${column} > 0`,
      )
      .bind(input.tenantId, input.periodStart.toISOString())
      .run();
  }
}
