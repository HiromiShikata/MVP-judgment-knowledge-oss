import type { TenantUsagePeriod } from "../../../entity/TenantUsagePeriod.js";

export type TenantUsageKind = "consultation" | "documentExtraction";

export interface TenantUsageRepository {
  findTenantUsagePeriod(
    tenantId: string,
    periodStart: Date,
  ): Promise<TenantUsagePeriod | null>;
  incrementIfBelow(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
    limit: number;
  }): Promise<boolean>;
  decrement(input: {
    tenantId: string;
    periodStart: Date;
    kind: TenantUsageKind;
  }): Promise<void>;
}
