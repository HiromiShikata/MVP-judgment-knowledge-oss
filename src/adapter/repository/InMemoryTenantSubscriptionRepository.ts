import type { TenantSubscription } from "../../domain/entity/TenantSubscription.js";
import type { TenantSubscriptionRepository } from "../../domain/usecase/adapter-interface/repository/TenantSubscriptionRepository.js";

export class InMemoryTenantSubscriptionRepository
  implements TenantSubscriptionRepository
{
  constructor(private readonly subscriptions: TenantSubscription[] = []) {}

  async findTenantSubscription(tenantId: string) {
    return (
      this.subscriptions.find((item) => item.tenantId === tenantId) ?? null
    );
  }

  async findTenantSubscriptionByStripeSubscriptionId(
    stripeSubscriptionId: string,
  ) {
    return (
      this.subscriptions.find(
        (item) => item.stripeSubscriptionId === stripeSubscriptionId,
      ) ?? null
    );
  }

  async findTenantSubscriptionByStripeCustomerId(stripeCustomerId: string) {
    return (
      this.subscriptions.find(
        (item) => item.stripeCustomerId === stripeCustomerId,
      ) ?? null
    );
  }

  async listTenantSubscriptions() {
    return [...this.subscriptions];
  }

  async deleteTenantSubscription(tenantId: string) {
    const index = this.subscriptions.findIndex(
      (item) => item.tenantId === tenantId,
    );
    if (index >= 0) this.subscriptions.splice(index, 1);
  }

  async saveTenantSubscription(subscription: TenantSubscription) {
    const index = this.subscriptions.findIndex(
      (item) => item.tenantId === subscription.tenantId,
    );
    const stored = index < 0 ? undefined : this.subscriptions[index];
    if (isOlderStripeReading(stored, subscription)) return;
    const observed =
      subscription.stripeStateObservedAt ?? stored?.stripeStateObservedAt;
    const merged = { ...subscription, stripeStateObservedAt: observed };
    if (index < 0) this.subscriptions.push(merged);
    else this.subscriptions[index] = merged;
  }
}

const isOlderStripeReading = (
  stored: TenantSubscription | undefined,
  incoming: TenantSubscription,
): boolean => {
  const storedAt = stored?.stripeStateObservedAt ?? null;
  const incomingAt = incoming.stripeStateObservedAt ?? null;
  return (
    storedAt !== null &&
    incomingAt !== null &&
    storedAt.getTime() > incomingAt.getTime()
  );
};
