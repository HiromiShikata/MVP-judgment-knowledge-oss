import { UnavailableError } from "../../entity/DomainError.js";
import type { SubscriptionPlan } from "../../entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { saveSubscriptionSnapshot } from "../billing/stripeWebhookHandle.js";

export type TenantContractLimit = {
  plan: SubscriptionPlan;
  periodStart: Date;
  periodEnd: Date;
};

const renewedSubscriptionIfStoredPeriodEnded = async (
  dependencies: AppDependencies,
  stored: TenantSubscription,
): Promise<TenantSubscription> => {
  const now = dependencies.clock.now();
  if (
    stored.currentPeriodEnd === null ||
    stored.currentPeriodEnd.getTime() > now.getTime() ||
    stored.stripeSubscriptionId === null
  )
    return stored;
  const payment = dependencies.payment;
  if (payment === null) throw new UnavailableError();
  const observedAt = dependencies.clock.now();
  const reading = await payment.getSubscription(stored.stripeSubscriptionId);
  await saveSubscriptionSnapshot(
    dependencies,
    `tenantContractLimitFind:${stored.tenantId}`,
    reading,
    observedAt,
  );
  if (reading.status !== "active" && reading.status !== "trialing")
    return stored;
  return {
    ...stored,
    currentPeriodStart: reading.currentPeriodStart,
    currentPeriodEnd: reading.currentPeriodEnd,
  };
};

export const tenantContractLimitFind = async (
  dependencies: AppDependencies,
  tenantId: string,
): Promise<TenantContractLimit | null> => {
  if (!dependencies.paidSaas.enabled) return null;
  const stored =
    await dependencies.tenantSubscriptionRepository.findTenantSubscription(
      tenantId,
    );
  if (!stored) return null;
  const subscription = await renewedSubscriptionIfStoredPeriodEnded(
    dependencies,
    stored,
  );
  if (
    subscription.currentPeriodStart === null ||
    subscription.currentPeriodEnd === null
  )
    throw new UnavailableError();
  const plan = dependencies.paidSaas.plans.find(
    (item) => item.code === subscription.planCode,
  );
  if (!plan) throw new UnavailableError();
  return {
    plan,
    periodStart: subscription.currentPeriodStart,
    periodEnd: subscription.currentPeriodEnd,
  };
};
