import type { TenantSubscription } from "../entity/TenantSubscription.js";

export const TENANT_DATA_RETENTION_DAYS = 90;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export const tenantDataDeletionDate = (
  subscription: TenantSubscription | null,
): Date | null => {
  if (subscription === null) return null;
  const end =
    subscription.endedAt ??
    (subscription.cancelAtPeriodEnd ? subscription.currentPeriodEnd : null);
  if (end === null) return null;
  return new Date(
    end.getTime() + TENANT_DATA_RETENTION_DAYS * DAY_IN_MILLISECONDS,
  );
};
