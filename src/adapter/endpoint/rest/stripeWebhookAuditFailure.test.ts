import { describe, expect, it } from "vitest";
import type { AuditLogEntry } from "../../../domain/entity/AuditLogEntry.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  PaymentPort,
  StripeWebhookEnvelope,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import type { AuditLogEntryRepository } from "../../../domain/usecase/adapter-interface/repository/AuditLogEntryRepository.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryAuditLogEntryRepository } from "../../repository/InMemoryAuditLogEntryRepository.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";

const NOW = new Date("2026-06-10T00:00:00.000Z");
const PERIOD_START = new Date("2026-06-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-07-01T00:00:00.000Z");
const EVENT: StripeWebhookEnvelope = {
  eventId: "evt_audit_failure",
  type: "customer.subscription.updated",
  stripeSubscriptionId: "sub_tenant-a",
};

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
    return {
      stripeCustomerId: "cus_tenant-a",
      stripeSubscriptionId: "sub_tenant-a",
      status: "past_due",
      currentPeriodStart: PERIOD_START,
      currentPeriodEnd: PERIOD_END,
      cancelAtPeriodEnd: false,
    };
  },
  async verifyWebhook(_rawBody, signature) {
    if (signature !== "valid-signature")
      throw new Error("signature does not match");
    return EVENT;
  },
};

const failingOnce = (
  inner: AuditLogEntryRepository,
): AuditLogEntryRepository => {
  let failuresLeft = 1;
  return {
    async saveAuditLogEntry(entry) {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new Error("audit store unavailable");
      }
      await inner.saveAuditLogEntry(entry);
    },
    findAuditLogEntry: (id) => inner.findAuditLogEntry(id),
    listAuditLogEntries: (input) => inner.listAuditLogEntries(input),
  };
};

const setUp = async () => {
  const mail = new InMemoryMailSender();
  const dependencies: AppDependencies = createInMemoryDependencies({
    clock: new InMemoryClock(NOW),
    mail,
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
  dependencies.auditLogEntryRepository = failingOnce(
    new InMemoryAuditLogEntryRepository(),
  );
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
    storedSubscription,
  );
  return { app: createApp(dependencies), dependencies, mail };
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

describe("payment notice whose audit entry cannot be written", () => {
  it("answers 500 and leaves the event unhandled, then a repeated delivery ends in the new state with one entry", async () => {
    const { app, dependencies, mail } = await setUp();

    const failed = await sendNotice(app);

    expect(failed.status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe("ops@example.com");
    expect(
      (
        await dependencies.stripeWebhookEventRepository.findStripeWebhookEvent(
          EVENT.eventId,
        )
      )?.processedAt,
    ).toBeFalsy();
    expect(await contractStateChangedEntries(dependencies)).toHaveLength(0);

    const repeated = await sendNotice(app);

    expect(repeated.status).toBe(200);
    expect(
      (
        await dependencies.tenantSubscriptionRepository.findTenantSubscription(
          "tenant-a",
        )
      )?.status,
    ).toBe("paymentFailed");
    expect(await contractStateChangedEntries(dependencies)).toHaveLength(1);
    expect(
      (
        await dependencies.stripeWebhookEventRepository.findStripeWebhookEvent(
          EVENT.eventId,
        )
      )?.processedAt,
    ).toBeTruthy();
  });
});
