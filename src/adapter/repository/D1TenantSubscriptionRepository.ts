import type {
  TenantSubscription,
  TenantSubscriptionStatus,
} from "../../domain/entity/TenantSubscription.js";
import type { TenantSubscriptionRepository } from "../../domain/usecase/adapter-interface/repository/TenantSubscriptionRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";

const SELECT_COLUMNS =
  "tenant_id, plan_code, status, stripe_customer_id, stripe_subscription_id, current_period_start, current_period_end, cancel_at_period_end, started_at, ended_at, data_deleted_at, stripe_state_observed_at";

const optionalString = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);

const optionalDate = (value: unknown): Date | null => {
  const text = optionalString(value);
  return text === null ? null : new Date(text);
};

const toSubscription = (row: Record<string, unknown>): TenantSubscription => ({
  tenantId: String(row.tenant_id),
  planCode: optionalString(row.plan_code),
  status: String(row.status) as TenantSubscriptionStatus,
  stripeCustomerId: optionalString(row.stripe_customer_id),
  stripeSubscriptionId: optionalString(row.stripe_subscription_id),
  currentPeriodStart: optionalDate(row.current_period_start),
  currentPeriodEnd: optionalDate(row.current_period_end),
  cancelAtPeriodEnd: Number(row.cancel_at_period_end) === 1,
  startedAt: optionalDate(row.started_at),
  endedAt: optionalDate(row.ended_at),
  dataDeletedAt: optionalDate(row.data_deleted_at),
  stripeStateObservedAt: optionalDate(row.stripe_state_observed_at),
});

const UPSERT_ASSIGNMENTS = [
  "plan_code = excluded.plan_code",
  "status = excluded.status",
  "stripe_customer_id = excluded.stripe_customer_id",
  "stripe_subscription_id = excluded.stripe_subscription_id",
  "current_period_start = excluded.current_period_start",
  "current_period_end = excluded.current_period_end",
  "cancel_at_period_end = excluded.cancel_at_period_end",
  "started_at = excluded.started_at",
  "ended_at = excluded.ended_at",
  "data_deleted_at = excluded.data_deleted_at",
  "stripe_state_observed_at = COALESCE(excluded.stripe_state_observed_at, tenant_subscription.stripe_state_observed_at)",
].join(", ");

const observedText = (subscription: TenantSubscription): string | null =>
  subscription.stripeStateObservedAt?.toISOString() ?? null;

const bindingsOf = (
  subscription: TenantSubscription,
): (string | number | null)[] => [
  subscription.tenantId,
  subscription.planCode,
  subscription.status,
  subscription.stripeCustomerId,
  subscription.stripeSubscriptionId,
  subscription.currentPeriodStart?.toISOString() ?? null,
  subscription.currentPeriodEnd?.toISOString() ?? null,
  subscription.cancelAtPeriodEnd ? 1 : 0,
  subscription.startedAt?.toISOString() ?? null,
  subscription.endedAt?.toISOString() ?? null,
  subscription.dataDeletedAt?.toISOString() ?? null,
  observedText(subscription),
];

export class D1TenantSubscriptionRepository
  implements TenantSubscriptionRepository
{
  constructor(private readonly database: D1DatabaseLike) {}

  async findTenantSubscription(
    tenantId: string,
  ): Promise<TenantSubscription | null> {
    return this.findOne("tenant_id = ?", tenantId);
  }

  async findTenantSubscriptionByStripeSubscriptionId(
    stripeSubscriptionId: string,
  ): Promise<TenantSubscription | null> {
    return this.findOne("stripe_subscription_id = ?", stripeSubscriptionId);
  }

  async findTenantSubscriptionByStripeCustomerId(
    stripeCustomerId: string,
  ): Promise<TenantSubscription | null> {
    return this.findOne("stripe_customer_id = ?", stripeCustomerId);
  }

  async deleteTenantSubscription(tenantId: string): Promise<void> {
    await this.database
      .prepare("DELETE FROM tenant_subscription WHERE tenant_id = ?")
      .bind(tenantId)
      .run();
  }

  async listTenantSubscriptions(): Promise<TenantSubscription[]> {
    const result = await this.database
      .prepare("SELECT * FROM tenant_subscription")
      .all();
    return result.results.map(toSubscription);
  }

  async saveTenantSubscription(
    subscription: TenantSubscription,
  ): Promise<void> {
    await this.database
      .prepare(
        `INSERT INTO tenant_subscription (${SELECT_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET ${UPSERT_ASSIGNMENTS}
         WHERE tenant_subscription.stripe_state_observed_at IS NULL OR ? IS NULL OR tenant_subscription.stripe_state_observed_at <= ?`,
      )
      .bind(
        ...bindingsOf(subscription),
        observedText(subscription),
        observedText(subscription),
      )
      .run();
  }

  private async findOne(
    condition: string,
    value: string,
  ): Promise<TenantSubscription | null> {
    const row = await this.database
      .prepare(
        `SELECT ${SELECT_COLUMNS} FROM tenant_subscription WHERE ${condition}`,
      )
      .bind(value)
      .first();
    return row === null ? null : toSubscription(row);
  }
}
