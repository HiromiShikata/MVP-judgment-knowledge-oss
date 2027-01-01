import type { TenantSubscription } from "../../../entity/TenantSubscription.js";

export interface TenantSubscriptionRepository {
  findTenantSubscription(tenantId: string): Promise<TenantSubscription | null>;
  findTenantSubscriptionByStripeSubscriptionId(
    stripeSubscriptionId: string,
  ): Promise<TenantSubscription | null>;
  findTenantSubscriptionByStripeCustomerId(
    stripeCustomerId: string,
  ): Promise<TenantSubscription | null>;
  listTenantSubscriptions(): Promise<TenantSubscription[]>;
  saveTenantSubscription(subscription: TenantSubscription): Promise<void>;
  deleteTenantSubscription(tenantId: string): Promise<void>;
}
