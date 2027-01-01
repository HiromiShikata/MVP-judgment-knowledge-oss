import { describe, expect, it } from "vitest";
import type { PaymentPort } from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { stripeWebhookHandle } from "../../../domain/usecase/billing/stripeWebhookHandle.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";

const notificationTo = "ops@example.com";

const setUp = () => {
  const mail = new InMemoryMailSender();
  const payment: PaymentPort = {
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
    async getSubscription(stripeSubscriptionId) {
      return {
        stripeCustomerId: "cus_unknown",
        stripeSubscriptionId,
        status: "active",
        currentPeriodStart: new Date("2026-12-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
        cancelAtPeriodEnd: false,
      };
    },
    async verifyWebhook(rawBody) {
      return {
        eventId: rawBody,
        type: "customer.subscription.updated",
        stripeSubscriptionId: "sub_unknown",
      };
    },
  };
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
  return { dependencies, mail };
};

describe("Stripe webhook for an unknown customer", () => {
  it("returns ignored and notifies the operator with an error mail", async () => {
    const { dependencies, mail } = setUp();

    const outcome = await stripeWebhookHandle(dependencies, {
      rawBody: "evt_unknown",
      signature: "valid",
    });

    expect(outcome).toBe("ignored");
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe(notificationTo);
    expect(mail.sent[0]?.subject).toContain("UnknownStripeCustomerError");
  });
});
