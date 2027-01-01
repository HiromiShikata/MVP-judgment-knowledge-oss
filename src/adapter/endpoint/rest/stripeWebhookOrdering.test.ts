import { describe, expect, it } from "vitest";
import type {
  PaymentPort,
  StripeSubscriptionSnapshot,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { stripeWebhookHandle } from "../../../domain/usecase/billing/stripeWebhookHandle.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";

const olderReading: StripeSubscriptionSnapshot = {
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: "sub_tenant-a",
  status: "active",
  currentPeriodStart: new Date("2026-11-30T00:00:00.000Z"),
  currentPeriodEnd: new Date("2026-12-30T00:00:00.000Z"),
  cancelAtPeriodEnd: false,
};
const newerReading: StripeSubscriptionSnapshot = {
  ...olderReading,
  currentPeriodStart: new Date("2026-12-30T00:00:00.000Z"),
  currentPeriodEnd: new Date("2027-01-30T00:00:00.000Z"),
};

const readingsInOrder = (...readings: StripeSubscriptionSnapshot[]) => {
  let calls = 0;
  return async () => {
    const reading = readings[Math.min(calls, readings.length - 1)];
    calls += 1;
    if (reading === undefined) throw new Error("no reading");
    return reading;
  };
};

const setUp = async () => {
  const clock = new InMemoryClock(new Date("2026-12-28T09:00:00.000Z"));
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
    getSubscription: readingsInOrder(olderReading, newerReading),
    async verifyWebhook(rawBody) {
      return {
        eventId: rawBody,
        type: "customer.subscription.updated",
        stripeSubscriptionId: "sub_tenant-a",
      };
    },
  };
  const dependencies: AppDependencies = createInMemoryDependencies({
    clock,
    mail: new InMemoryMailSender(),
    payment,
    paidSaas: {
      enabled: true,
      plans: [],
      appBaseUrl: "https://app.example",
      errorNotificationTo: null,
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
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription({
    tenantId: "tenant-a",
    planCode: "basic",
    status: "active",
    stripeCustomerId: "cus_tenant-a",
    stripeSubscriptionId: "sub_tenant-a",
    currentPeriodStart: olderReading.currentPeriodStart,
    currentPeriodEnd: olderReading.currentPeriodEnd,
    cancelAtPeriodEnd: false,
    startedAt: olderReading.currentPeriodStart,
    endedAt: null,
    dataDeletedAt: null,
  });
  return { dependencies, clock };
};

describe("Stripe webhook ordering", () => {
  it("keeps the newest Stripe reading when an older delivery saves last", async () => {
    const { dependencies, clock } = await setUp();
    const repository = dependencies.tenantSubscriptionRepository;
    const saveInOrder = repository.saveTenantSubscription.bind(repository);
    let interleaved = false;
    repository.saveTenantSubscription = async (subscription) => {
      if (!interleaved) {
        interleaved = true;
        clock.set(new Date("2026-12-28T09:00:01.000Z"));
        await stripeWebhookHandle(dependencies, {
          rawBody: "evt_newer",
          signature: "valid",
        });
      }
      await saveInOrder(subscription);
    };

    await stripeWebhookHandle(dependencies, {
      rawBody: "evt_older",
      signature: "valid",
    });

    const stored = await repository.findTenantSubscription("tenant-a");
    expect(stored?.currentPeriodEnd?.toISOString()).toBe(
      "2027-01-30T00:00:00.000Z",
    );
  });
});
