import { describe, expect, it } from "vitest";
import type {
  PaymentPort,
  StripeWebhookEnvelope,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";

const notificationTo = "ops@example.com";
const webhookEvent: StripeWebhookEnvelope = {
  eventId: "evt_failure",
  type: "customer.subscription.updated",
  stripeSubscriptionId: "sub_tenant-a",
};

const paymentWith = (
  getSubscription: PaymentPort["getSubscription"],
): PaymentPort => ({
  async createCustomer() {
    throw new Error("not used");
  },
  async createCheckoutSession() {
    throw new Error("not used");
  },
  async createPortalSession() {
    throw new Error("not used");
  },
  async listCustomerSubscriptions() {
    return [];
  },
  async listOpenCheckoutSessions() {
    return [];
  },
  async expireCheckoutSession() {
    throw new Error("not used");
  },
  async openInvoiceUrl() {
    return null;
  },
  getSubscription,
  async verifyWebhook(_rawBody, signature) {
    if (signature !== "valid-signature")
      throw new Error("signature does not match");
    return webhookEvent;
  },
});

const setUp = async (payment: PaymentPort) => {
  const mail = new InMemoryMailSender();
  const dependencies: AppDependencies = createInMemoryDependencies({
    clock: new InMemoryClock(new Date("2026-12-28T09:00:00.000Z")),
    mail,
    payment,
    paidSaas: {
      enabled: true,
      plans: [],
      appBaseUrl: "https://app.example",
      errorNotificationTo: notificationTo,
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      legalVersions: {
        termsOfService: "terms-test",
        privacyPolicy: "privacy-test",
        commercialTransactions: "commercial-test",
      },
    },
  });
  await bootstrapTenant(dependencies, {
    tenantId: "tenant-a",
    tenantName: "テナントA",
    loginMethods: ["password"],
    superAdmin: {
      email: "admin@example.com",
      name: "管理者",
      password: "correct-password-123",
    },
    seedJudgmentCases: [],
  });
  return { app: createApp(dependencies), dependencies, mail };
};

describe("Stripe webhook failures", () => {
  it("answers 500, notifies the error with the webhook route and leaves the event unprocessed", async () => {
    const { app, dependencies, mail } = await setUp(
      paymentWith(async () => {
        throw new Error("stripe unavailable");
      }),
    );
    const response = await app.request(
      new Request("https://app.example/api/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": "valid-signature" },
        body: JSON.stringify({ id: webhookEvent.eventId }),
      }),
    );

    expect(response.status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe(notificationTo);
    expect(mail.sent[0]?.subject).toContain("/api/stripe/webhook");
    expect(
      (
        await dependencies.stripeWebhookEventRepository.findStripeWebhookEvent(
          webhookEvent.eventId,
        )
      )?.processedAt,
    ).toBeFalsy();
  });

  it("answers 400 without a notification when the signature does not match", async () => {
    const { app, mail } = await setUp(
      paymentWith(async () => {
        throw new Error("not reached");
      }),
    );
    const response = await app.request(
      new Request("https://app.example/api/stripe/webhook", {
        method: "POST",
        headers: { "stripe-signature": "forged-signature" },
        body: JSON.stringify({ id: webhookEvent.eventId }),
      }),
    );
    expect(response.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });
});
