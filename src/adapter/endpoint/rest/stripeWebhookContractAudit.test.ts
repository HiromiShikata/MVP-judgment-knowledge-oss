import { describe, expect, it } from "vitest";
import type { AuditLogEntry } from "../../../domain/entity/AuditLogEntry.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  PaymentPort,
  StripeSubscriptionSnapshot,
  StripeWebhookEnvelope,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";

const NOW = new Date("2026-06-10T00:00:00.000Z");
const PERIOD_START = new Date("2026-06-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-07-01T00:00:00.000Z");
const NEXT_PERIOD_END = new Date("2026-08-01T00:00:00.000Z");

const storedSubscription: TenantSubscription = {
  tenantId: "tenant-a",
  planCode: "standard",
  status: "active",
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: "sub_tenant-a",
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  cancelAtPeriodEnd: false,
  startedAt: PERIOD_START,
  endedAt: null,
  dataDeletedAt: null,
};

const storedSnapshot: StripeSubscriptionSnapshot = {
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: "sub_tenant-a",
  status: "active",
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  cancelAtPeriodEnd: false,
};

const setUp = async (snapshot: StripeSubscriptionSnapshot) => {
  let eventCount = 0;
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
    async getSubscription() {
      return snapshot;
    },
    async verifyWebhook(): Promise<StripeWebhookEnvelope> {
      eventCount += 1;
      return {
        eventId: `evt_${eventCount}`,
        type: "customer.subscription.updated",
        stripeSubscriptionId: "sub_tenant-a",
      };
    },
  };
  const dependencies: AppDependencies = createInMemoryDependencies({
    clock: new InMemoryClock(NOW),
    mail: new InMemoryMailSender(),
    payment,
    paidSaas: {
      enabled: true,
      plans: [],
      appBaseUrl: "https://app.example",
      errorNotificationTo: "ops@example.com",
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      legalVersions: {
        termsOfService: "terms-test",
        privacyPolicy: "privacy-test",
        commercialTransactions: "commercial-test",
      },
    },
  });
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
    storedSubscription,
  );
  return { app: createApp(dependencies), dependencies };
};

const sendNotice = (app: ReturnType<typeof createApp>) =>
  app.request(
    new Request("https://app.example/api/stripe/webhook", {
      method: "POST",
      headers: { "stripe-signature": "valid-signature" },
      body: "{}",
    }),
  );

const contractStateChangedEntries = async (
  dependencies: AppDependencies,
): Promise<AuditLogEntry[]> =>
  (
    await dependencies.auditLogEntryRepository.listAuditLogEntries({
      tenantId: "tenant-a",
      before: null,
      limit: 100,
    })
  ).filter((entry) => entry.action === "contractStateChanged");

describe("contractStateChanged audit entry of a payment notice", () => {
  const cases: {
    name: string;
    snapshot: StripeSubscriptionSnapshot;
    expectedEntries: number;
  }[] = [
    {
      name: "a notice repeating the stored state writes no entry",
      snapshot: storedSnapshot,
      expectedEntries: 0,
    },
    {
      name: "a status change writes one entry",
      snapshot: { ...storedSnapshot, status: "past_due" },
      expectedEntries: 1,
    },
    {
      name: "a period change writes one entry",
      snapshot: { ...storedSnapshot, currentPeriodEnd: NEXT_PERIOD_END },
      expectedEntries: 1,
    },
    {
      name: "a cancellation at period end writes one entry",
      snapshot: { ...storedSnapshot, cancelAtPeriodEnd: true },
      expectedEntries: 1,
    },
  ];

  for (const testCase of cases) {
    it(testCase.name, async () => {
      const { app, dependencies } = await setUp(testCase.snapshot);

      const response = await sendNotice(app);

      expect(response.status).toBe(200);
      expect((await contractStateChangedEntries(dependencies)).length).toBe(
        testCase.expectedEntries,
      );
    });
  }

  it("writes one entry for the first change and none for the repeated notices after it", async () => {
    const { app, dependencies } = await setUp({
      ...storedSnapshot,
      status: "past_due",
    });

    await sendNotice(app);
    await sendNotice(app);
    await sendNotice(app);

    expect((await contractStateChangedEntries(dependencies)).length).toBe(1);
  });
});
