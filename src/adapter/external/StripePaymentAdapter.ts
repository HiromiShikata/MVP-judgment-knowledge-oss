import Stripe from "stripe";
import { BadRequestError } from "../../domain/entity/DomainError.js";
import type {
  PaymentPort,
  StripeCheckoutSessionSnapshot,
  StripeSubscriptionSnapshot,
  StripeSubscriptionStatus,
  StripeWebhookEnvelope,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export type StripePaymentAdapterOptions = {
  secretKey: string;
  webhookSecret: string;
  taxRateId: string;
  apiBaseUrl: string;
  fetchFunction?: typeof fetch;
};

const WEBHOOK_TOLERANCE_SECONDS = 300;

const STRIPE_SUBSCRIPTION_STATUSES: readonly StripeSubscriptionStatus[] = [
  "active",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "past_due",
  "paused",
  "trialing",
  "unpaid",
];

export const parseStripeSubscriptionStatus = (
  value: string,
): StripeSubscriptionStatus => {
  const status = STRIPE_SUBSCRIPTION_STATUSES.find(
    (candidate) => candidate === value,
  );
  if (status === undefined)
    throw new Error(`Unknown Stripe subscription status: ${value}`);
  return status;
};

const idOf = (
  value: string | { id: string } | null | undefined,
): string | null => {
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value : value.id;
};

const subscriptionIdOf = (event: Stripe.Event): string | null => {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      return event.data.object.id;
    case "checkout.session.completed":
      return idOf(event.data.object.subscription);
    case "invoice.paid":
    case "invoice.payment_failed":
      return idOf(event.data.object.parent?.subscription_details?.subscription);
    default:
      return null;
  }
};

const subscriptionSnapshotOf = (
  subscription: Stripe.Subscription,
): StripeSubscriptionSnapshot => {
  const items = subscription.items.data;
  if (items.length === 0) throw new Error("Stripe subscription has no items");
  const stripeCustomerId = idOf(subscription.customer);
  if (stripeCustomerId === null)
    throw new Error("Stripe subscription has no customer");
  return {
    stripeCustomerId,
    stripeSubscriptionId: subscription.id,
    status: parseStripeSubscriptionStatus(subscription.status),
    currentPeriodStart: new Date(
      Math.min(...items.map((item) => item.current_period_start)) * 1000,
    ),
    currentPeriodEnd: new Date(
      Math.max(...items.map((item) => item.current_period_end)) * 1000,
    ),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  };
};

export class StripePaymentAdapter implements PaymentPort {
  private readonly stripe: Stripe;

  constructor(private readonly options: StripePaymentAdapterOptions) {
    if (options.secretKey.trim() === "")
      throw new Error(
        "STRIPE_SECRET_KEY is missing (PAID_SAAS_ENABLED is true)",
      );
    if (options.webhookSecret.trim() === "")
      throw new Error(
        "STRIPE_WEBHOOK_SECRET is missing (PAID_SAAS_ENABLED is true)",
      );
    if (options.taxRateId.trim() === "")
      throw new Error(
        "STRIPE_TAX_RATE_ID is missing (PAID_SAAS_ENABLED is true)",
      );
    const url = new URL(options.apiBaseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      throw new Error("STRIPE_API_BASE_URL must be an http or https URL");
    this.stripe = new Stripe(options.secretKey, {
      protocol: url.protocol === "https:" ? "https" : "http",
      host: url.hostname,
      ...(url.port === "" ? {} : { port: Number(url.port) }),
      httpClient: Stripe.createFetchHttpClient(options.fetchFunction),
      telemetry: false,
    });
  }

  async createCustomer(input: {
    tenantId: string;
    email: string;
    name: string;
    idempotencyKey: string;
  }): Promise<string> {
    const customer = await this.stripe.customers.create(
      {
        email: input.email,
        name: input.name,
        metadata: { tenantId: input.tenantId },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return customer.id;
  }

  async createCheckoutSession(input: {
    tenantId: string;
    stripeCustomerId: string;
    stripePriceId: string;
    successUrl: string;
    cancelUrl: string;
    idempotencyKey: string;
  }): Promise<string> {
    const session = await this.stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: input.stripeCustomerId,
        client_reference_id: input.tenantId,
        allowed_payment_method_types: ["card"],
        line_items: [
          {
            price: input.stripePriceId,
            quantity: 1,
            tax_rates: [this.options.taxRateId],
          },
        ],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: {
          tenantId: input.tenantId,
          stripePriceId: input.stripePriceId,
        },
        subscription_data: { metadata: { tenantId: input.tenantId } },
      },
      { idempotencyKey: input.idempotencyKey },
    );
    if (session.url === null)
      throw new Error("Stripe returned a checkout session without a URL");
    return session.url;
  }

  async createPortalSession(input: {
    stripeCustomerId: string;
    returnUrl: string;
  }): Promise<string> {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: input.stripeCustomerId,
      return_url: input.returnUrl,
    });
    return session.url;
  }

  async getSubscription(
    stripeSubscriptionId: string,
  ): Promise<StripeSubscriptionSnapshot> {
    return subscriptionSnapshotOf(
      await this.stripe.subscriptions.retrieve(stripeSubscriptionId),
    );
  }

  async listCustomerSubscriptions(
    stripeCustomerId: string,
  ): Promise<StripeSubscriptionSnapshot[]> {
    const subscriptions = await this.stripe.subscriptions.list({
      customer: stripeCustomerId,
      status: "all",
      limit: 100,
    });
    return subscriptions.data.map(subscriptionSnapshotOf);
  }

  async listOpenCheckoutSessions(
    stripeCustomerId: string,
  ): Promise<StripeCheckoutSessionSnapshot[]> {
    const sessions = await this.stripe.checkout.sessions.list({
      customer: stripeCustomerId,
      status: "open",
      limit: 100,
    });
    return sessions.data.map((session) => ({
      id: session.id,
      url: session.url,
      stripePriceId: session.metadata?.stripePriceId ?? null,
    }));
  }

  async openInvoiceUrl(stripeCustomerId: string): Promise<string | null> {
    const invoices = await this.stripe.invoices.list({
      customer: stripeCustomerId,
      status: "open",
      limit: 1,
    });
    return invoices.data[0]?.hosted_invoice_url ?? null;
  }

  async expireCheckoutSession(checkoutSessionId: string): Promise<void> {
    await this.stripe.checkout.sessions.expire(checkoutSessionId);
  }

  async verifyWebhook(
    rawBody: string,
    signature: string,
  ): Promise<StripeWebhookEnvelope> {
    let event: Stripe.Event;
    try {
      event = await this.stripe.webhooks.constructEventAsync(
        rawBody,
        signature,
        this.options.webhookSecret,
        WEBHOOK_TOLERANCE_SECONDS,
        Stripe.createSubtleCryptoProvider(),
      );
    } catch {
      throw new BadRequestError();
    }
    return {
      eventId: event.id,
      type: event.type,
      stripeSubscriptionId: subscriptionIdOf(event),
    };
  }
}
