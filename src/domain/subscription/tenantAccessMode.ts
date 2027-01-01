import type { TenantSubscription } from "../entity/TenantSubscription.js";

export type TenantAccessMode =
  "full" | "paymentRequired" | "exportOnly" | "deleted";

export const tenantAccessMode = (
  subscription: TenantSubscription | null,
  now: Date,
): TenantAccessMode => {
  if (subscription === null) return "full";
  if (subscription.dataDeletedAt !== null) return "deleted";
  if (subscription.status === "pendingPayment") return "paymentRequired";
  if (subscription.status === "paymentFailed") return "paymentRequired";
  if (subscription.status === "ended") return "exportOnly";
  const periodEnd = subscription.currentPeriodEnd;
  if (
    subscription.cancelAtPeriodEnd &&
    periodEnd !== null &&
    now.getTime() >= periodEnd.getTime()
  )
    return "exportOnly";
  return "full";
};
