import type { TenantUsagePeriod } from "../../domain/entity/TenantUsagePeriod.js";
import type {
  TenantUsageKind,
  TenantUsageRepository,
} from "../../domain/usecase/adapter-interface/repository/TenantUsageRepository.js";

const sameDay = (left: Date, right: Date) => left.getTime() === right.getTime();

export class InMemoryTenantUsageRepository implements TenantUsageRepository {
  constructor(private readonly periods: TenantUsagePeriod[] = []) {}

  async findTenantUsagePeriod(tenantId: string, periodStart: Date) {
    return (
      this.periods.find(
        (item) =>
          item.tenantId === tenantId && sameDay(item.periodStart, periodStart),
      ) ?? null
    );
  }

  async incrementIfBelow(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
    limit: number;
  }) {
    const period = await this.findOrCreate(input.tenantId, input.periodStart);
    const current = countOf(period, input.kind);
    if (current >= input.limit) return false;
    setCount(period, input.kind, current + 1);
    return true;
  }

  async decrement(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
  }) {
    const period = await this.findOrCreate(input.tenantId, input.periodStart);
    setCount(period, input.kind, Math.max(0, countOf(period, input.kind) - 1));
  }

  private async findOrCreate(tenantId: string, periodStart: Date) {
    const existing = await this.findTenantUsagePeriod(tenantId, periodStart);
    if (existing) return existing;
    const created: TenantUsagePeriod = {
      tenantId,
      periodStart,
      consultationCount: 0,
      documentExtractionCount: 0,
    };
    this.periods.push(created);
    return created;
  }
}

const countOf = (period: TenantUsagePeriod, kind: TenantUsageKind) =>
  kind === "consultation"
    ? period.consultationCount
    : period.documentExtractionCount;

const setCount = (
  period: TenantUsagePeriod,
  kind: TenantUsageKind,
  value: number,
) => {
  if (kind === "consultation") period.consultationCount = value;
  else period.documentExtractionCount = value;
};
