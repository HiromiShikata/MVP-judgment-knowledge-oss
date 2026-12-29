import { UnauthorizedError } from "../../entity/DomainError.js";
import type { SubscriptionPlan } from "../../entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../entity/TenantSubscription.js";
import type { TenantAccessMode } from "../../subscription/tenantAccessMode.js";
import { tenantAccessMode } from "../../subscription/tenantAccessMode.js";
import { tenantDataDeletionDate } from "../../subscription/tenantDataDeletionDate.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { authenticate } from "../sessionAuth.js";
import { usagePeriodStart } from "../usage/usagePeriodStart.js";

export type SubscriptionUsage = {
  periodStart: Date;
  userCount: number;
  consultationCount: number;
  documentExtractionCount: number;
};

export type SubscriptionView = {
  subscription: Omit<
    TenantSubscription,
    "stripeCustomerId" | "stripeSubscriptionId"
  > | null;
  plan: SubscriptionPlan | null;
  usage: SubscriptionUsage;
  accessMode: TenantAccessMode;
  dataDeletionDate: Date | null;
};

export const subscriptionView = async (
  dependencies: AppDependencies,
  token: string,
): Promise<SubscriptionView> => {
  const auth = await authenticate(dependencies, token);
  const tenantId = auth.session.tenantId;
  if (tenantId === null) throw new UnauthorizedError();
  const now = dependencies.clock.now();
  const subscription =
    await dependencies.tenantSubscriptionRepository.findTenantSubscription(
      tenantId,
    );
  // The limit is counted per contract period (see tenantUsageRun), so the view
  // reads the same period key; a tenant without a contract has no counted period.
  const periodStart = subscription?.currentPeriodStart ?? usagePeriodStart(now);
  const usage = await dependencies.tenantUsageRepository.findTenantUsagePeriod(
    tenantId,
    periodStart,
  );
  const users = await dependencies.userRepository.listUsers(tenantId, "", 1, 0);
  return {
    subscription:
      subscription === null
        ? null
        : {
            tenantId: subscription.tenantId,
            planCode: subscription.planCode,
            status: subscription.status,
            currentPeriodStart: subscription.currentPeriodStart,
            currentPeriodEnd: subscription.currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            startedAt: subscription.startedAt,
            endedAt: subscription.endedAt,
            dataDeletedAt: subscription.dataDeletedAt,
          },
    plan:
      subscription === null
        ? null
        : (dependencies.paidSaas.plans.find(
            (plan) => plan.code === subscription.planCode,
          ) ?? null),
    usage: {
      periodStart,
      userCount: users.total,
      consultationCount: usage?.consultationCount ?? 0,
      documentExtractionCount: usage?.documentExtractionCount ?? 0,
    },
    accessMode: tenantAccessMode(subscription, now),
    dataDeletionDate: tenantDataDeletionDate(subscription),
  };
};
