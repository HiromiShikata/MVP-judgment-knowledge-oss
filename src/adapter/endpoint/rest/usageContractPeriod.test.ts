import { describe, expect, it } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type {
  PaymentPort,
  StripeSubscriptionSnapshot,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { tenantContractLimitFind } from "../../../domain/usecase/usage/tenantContractLimitFind.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";

const NOW = new Date("2026-07-10T00:00:00.000Z");
const OLD_PERIOD_START = new Date("2026-06-01T00:00:00.000Z");
const OLD_PERIOD_END = new Date("2026-07-01T00:00:00.000Z");
const RENEWED_PERIOD_END = new Date("2026-08-01T00:00:00.000Z");

const standardPlan: SubscriptionPlan = {
  code: "standard",
  name: "スタンダード",
  description: "標準の契約",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_standard_monthly",
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 20,
};

const readingOf = (
  status: StripeSubscriptionSnapshot["status"],
): StripeSubscriptionSnapshot => ({
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: "sub_tenant-a",
  status,
  currentPeriodStart: OLD_PERIOD_END,
  currentPeriodEnd: RENEWED_PERIOD_END,
  cancelAtPeriodEnd: false,
});

const setUp = (
  storedPeriodEnd: Date,
  reading: StripeSubscriptionSnapshot | null,
) => {
  const getSubscriptionCalls: string[] = [];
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
    async getSubscription(stripeSubscriptionId) {
      getSubscriptionCalls.push(stripeSubscriptionId);
      if (reading === null)
        throw new Error("Stripe was not expected to be read");
      return reading;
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
    async verifyWebhook() {
      throw new Error("not used");
    },
  };
  const dependencies: AppDependencies = createInMemoryDependencies({
    clock: new InMemoryClock(NOW),
    mail: new InMemoryMailSender(),
    payment,
    paidSaas: {
      enabled: true,
      plans: [standardPlan],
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
  void dependencies.tenantSubscriptionRepository.saveTenantSubscription({
    tenantId: "tenant-a",
    planCode: standardPlan.code,
    status: "active",
    stripeCustomerId: "cus_tenant-a",
    stripeSubscriptionId: "sub_tenant-a",
    currentPeriodStart: OLD_PERIOD_START,
    currentPeriodEnd: storedPeriodEnd,
    cancelAtPeriodEnd: false,
    startedAt: OLD_PERIOD_START,
    endedAt: null,
    dataDeletedAt: null,
  });
  return { dependencies, getSubscriptionCalls };
};

describe("contract period for usage", () => {
  it("reads Stripe once and uses the renewed period when the stored period has ended", async () => {
    const { dependencies, getSubscriptionCalls } = setUp(
      OLD_PERIOD_END,
      readingOf("active"),
    );

    const contract = await tenantContractLimitFind(dependencies, "tenant-a");

    expect(getSubscriptionCalls).toEqual(["sub_tenant-a"]);
    expect(contract?.periodStart).toEqual(OLD_PERIOD_END);
    expect(contract?.periodEnd).toEqual(RENEWED_PERIOD_END);
  });

  it("reads no Stripe state while the stored period is current", async () => {
    const { dependencies, getSubscriptionCalls } = setUp(
      RENEWED_PERIOD_END,
      null,
    );

    const contract = await tenantContractLimitFind(dependencies, "tenant-a");

    expect(getSubscriptionCalls).toHaveLength(0);
    expect(contract?.periodEnd).toEqual(RENEWED_PERIOD_END);
  });

  it("stops the tenant as payment failed when Stripe says the renewal is unpaid", async () => {
    const { dependencies, getSubscriptionCalls } = setUp(
      OLD_PERIOD_END,
      readingOf("unpaid"),
    );

    await tenantContractLimitFind(dependencies, "tenant-a");

    expect(getSubscriptionCalls).toHaveLength(1);
    expect(
      await dependencies.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      ),
    ).toMatchObject({ status: "paymentFailed" });
  });
});
