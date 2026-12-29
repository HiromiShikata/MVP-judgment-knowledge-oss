export type TenantSubscriptionStatus =
  "pendingPayment" | "active" | "paymentFailed" | "ended";

export type TenantSubscription = {
  tenantId: string;
  planCode: string | null;
  status: TenantSubscriptionStatus;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  startedAt: Date | null;
  endedAt: Date | null;
  dataDeletedAt: Date | null;
  stripeStateObservedAt?: Date | null;
};
