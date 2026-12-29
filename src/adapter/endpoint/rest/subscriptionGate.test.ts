import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { PermissionCode } from "../../../domain/entity/Permission.js";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  Clock,
  PaymentPort,
  StripeSubscriptionSnapshot,
  StripeWebhookEnvelope,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type {
  AppDependencies,
  LegalVersions,
} from "../../../domain/usecase/adapter-interface/ports.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryPasswordHasher } from "../../security/InMemoryPasswordHasher.js";
import { createApp } from "./createApp.js";
import { call, loginAs } from "./testSupport/apiFixture.js";

const NOW = new Date("2026-06-10T00:00:00.000Z");
const PERIOD_START = new Date("2026-06-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-07-01T00:00:00.000Z");
const PASSWORD = "correct-password-123";
const WEBHOOK_SECRET = "whsec_test_signing_secret";
const APP_BASE_URL = "https://app.example";
const BUSINESS_ROUTE = "/api/documents";

const legalVersions: LegalVersions = {
  termsOfService: "tos-2026-06",
  privacyPolicy: "privacy-2026-06",
  commercialTransactions: "commercial-2026-06",
};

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

const OWNER_PERMISSIONS: PermissionCode[] = [
  "viewJudgmentCases",
  "viewJudgmentCriteria",
  "consult",
  "recordJudgment",
  "registerDocuments",
  "manageUsers",
  "manageOrganizations",
  "manageTenantSettings",
  "manageSubscription",
  "viewAuditLog",
  "exportTenantData",
];

class FakeStripe implements PaymentPort {
  async listCustomerSubscriptions() {
    return [];
  }

  async listOpenCheckoutSessions() {
    return [];
  }

  async expireCheckoutSession(): Promise<void> {
    throw new Error("not used");
  }
  async openInvoiceUrl() {
    return null;
  }

  readonly getSubscriptionCalls: string[] = [];
  readonly snapshots = new Map<string, StripeSubscriptionSnapshot>();

  constructor(private readonly clock: Clock) {}

  async createCustomer(): Promise<string> {
    return "cus_unused";
  }

  async createCheckoutSession(): Promise<string> {
    return "https://checkout.example.test/unused";
  }

  async createPortalSession(): Promise<string> {
    return "https://portal.example.test/unused";
  }

  async getSubscription(
    stripeSubscriptionId: string,
  ): Promise<StripeSubscriptionSnapshot> {
    this.getSubscriptionCalls.push(stripeSubscriptionId);
    const snapshot = this.snapshots.get(stripeSubscriptionId);
    if (snapshot === undefined) throw new Error("Unknown subscription");
    return snapshot;
  }

  async verifyWebhook(
    rawBody: string,
    signature: string,
  ): Promise<StripeWebhookEnvelope> {
    const parts = new Map(
      signature.split(",").map((part): [string, string] => {
        const separator = part.indexOf("=");
        return [part.slice(0, separator), part.slice(separator + 1)];
      }),
    );
    const timestamp = Number(parts.get("t"));
    const expected = createHmac("sha256", WEBHOOK_SECRET)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");
    if (parts.get("v1") !== expected) throw new Error("Bad signature");
    if (Math.abs(this.clock.now().getTime() / 1000 - timestamp) > 300) {
      throw new Error("Timestamp outside the tolerance");
    }
    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data: { object: { id: string } };
    };
    return {
      eventId: event.id,
      type: event.type,
      stripeSubscriptionId: event.data.object.id,
    };
  }
}

const createSetup = (options: { enabled?: boolean } = {}) => {
  const clock = new InMemoryClock(NOW);
  const payment = new FakeStripe(clock);
  const deps = createInMemoryDependencies({
    clock,
    payment,
    paidSaas: {
      enabled: options.enabled ?? true,
      plans: [standardPlan],
      appBaseUrl: APP_BASE_URL,
      errorNotificationTo: null,
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      legalVersions,
    },
  });
  return { app: createApp(deps), clock, payment, deps };
};

type Setup = ReturnType<typeof createSetup>;

const subscriptionOf = (
  tenantId: string,
  overrides: Partial<TenantSubscription> = {},
): TenantSubscription => ({
  tenantId,
  planCode: "standard",
  status: "active",
  stripeCustomerId: `cus_${tenantId}`,
  stripeSubscriptionId: `sub_${tenantId}`,
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  cancelAtPeriodEnd: false,
  startedAt: PERIOD_START,
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

const ownerEmailOf = (tenantId: string) => `${tenantId}-owner@example.test`;

const seedUser = async (
  deps: AppDependencies,
  input: { id: string; tenantId: string; email: string; roleId: string },
) => {
  await deps.userRepository.saveUser({
    id: input.id,
    email: input.email,
    name: `利用者 ${input.id}`,
    passwordHash: await new InMemoryPasswordHasher().hash(PASSWORD),
    status: "active",
    tenantId: input.tenantId,
    roleIds: [input.roleId],
    organizationIds: [],
    viewableOrganizationIds: [],
  });
};

const seedTenant = async (
  deps: AppDependencies,
  tenantId: string,
  subscription: TenantSubscription | null,
) => {
  await deps.tenantRepository.saveTenant({
    id: tenantId,
    name: `テナント ${tenantId}`,
    loginMethods: ["password"],
    allowedEmailDomain: null,
    totpRequired: false,
  });
  const ownerRoleId = `role-owner-${tenantId}`;
  await deps.roleRepository.saveRole({
    id: ownerRoleId,
    name: "Owner",
    kind: "owner",
    permissions: OWNER_PERMISSIONS,
    tenantId,
  });
  await seedUser(deps, {
    id: `user-owner-${tenantId}`,
    tenantId,
    email: ownerEmailOf(tenantId),
    roleId: ownerRoleId,
  });
  if (subscription !== null) {
    await deps.tenantSubscriptionRepository.saveTenantSubscription(
      subscription,
    );
  }
};

const seedMember = async (
  deps: AppDependencies,
  tenantId: string,
  permissions: PermissionCode[],
) => {
  const roleId = `role-custom-${tenantId}`;
  await deps.roleRepository.saveRole({
    id: roleId,
    name: "Custom",
    kind: "custom",
    permissions,
    tenantId,
  });
  const email = `${tenantId}-member@example.test`;
  await seedUser(deps, {
    id: `user-member-${tenantId}`,
    tenantId,
    email,
    roleId,
  });
  return email;
};

const sign = (rawBody: string, timestampSeconds: number) => {
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${v1}`;
};

const sendWebhook = (
  app: Setup["app"],
  clock: InMemoryClock,
  event: { id: string; type: string; subscription: string },
) => {
  const rawBody = JSON.stringify({
    id: event.id,
    type: event.type,
    data: { object: { id: event.subscription } },
  });
  const timestamp = Math.floor(clock.now().getTime() / 1000);
  return app.request(
    new Request(`${APP_BASE_URL}/api/stripe/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": sign(rawBody, timestamp),
      },
      body: rawBody,
    }),
  );
};

const snapshotOf = (
  overrides: Partial<StripeSubscriptionSnapshot> = {},
): StripeSubscriptionSnapshot => ({
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: "sub_tenant-a",
  status: "active",
  currentPeriodStart: PERIOD_START,
  currentPeriodEnd: PERIOD_END,
  cancelAtPeriodEnd: false,
  ...overrides,
});

const ownerCookie = (setup: Setup, tenantId: string) =>
  loginAs(setup.app, ownerEmailOf(tenantId), PASSWORD);

const accessModeOf = async (setup: Setup, cookie: string) => {
  const response = await call(setup.app, cookie, "GET", "/api/subscription");
  expect(response.status).toBe(200);
  return ((await response.json()) as { accessMode: string }).accessMode;
};

describe("business routes by subscription state", () => {
  it.each([
    { status: "pendingPayment" as const, business: 402 },
    { status: "paymentFailed" as const, business: 402 },
    { status: "active" as const, business: 200 },
    { status: "ended" as const, business: 402 },
  ])(
    "answers $business for a $status tenant and keeps session, me and subscription",
    async ({ status, business }) => {
      const setup = createSetup();
      await seedTenant(
        setup.deps,
        "tenant-a",
        subscriptionOf("tenant-a", {
          status,
          endedAt: status === "ended" ? NOW : null,
        }),
      );
      const cookie = await ownerCookie(setup, "tenant-a");

      const businessResponse = await call(
        setup.app,
        cookie,
        "GET",
        BUSINESS_ROUTE,
      );
      const session = await call(setup.app, cookie, "GET", "/api/session");
      const me = await call(setup.app, cookie, "GET", "/api/me");
      const subscription = await call(
        setup.app,
        cookie,
        "GET",
        "/api/subscription",
      );

      expect(businessResponse.status).toBe(business);
      expect(session.status).toBe(200);
      expect(me.status).toBe(200);
      expect(subscription.status).toBe(200);
    },
  );

  it("answers the payment required error body on a business route", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    const cookie = await ownerCookie(setup, "tenant-a");

    const response = await call(setup.app, cookie, "GET", BUSINESS_ROUTE);

    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Payment required" });
  });
});

describe("payment result from the webhook", () => {
  it("makes the tenant usable after the first payment is confirmed", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    setup.payment.snapshots.set("sub_tenant-a", snapshotOf());
    const cookie = await ownerCookie(setup, "tenant-a");
    expect((await call(setup.app, cookie, "GET", BUSINESS_ROUTE)).status).toBe(
      402,
    );

    const webhook = await sendWebhook(setup.app, setup.clock, {
      id: "evt_paid",
      type: "invoice.paid",
      subscription: "sub_tenant-a",
    });

    expect(webhook.ok).toBe(true);
    expect((await call(setup.app, cookie, "GET", BUSINESS_ROUTE)).status).toBe(
      200,
    );
    expect(await accessModeOf(setup, cookie)).toBe("full");
  });

  it("stops business routes after a failed payment and keeps session, me and subscription", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    const cookie = await ownerCookie(setup, "tenant-a");
    expect((await call(setup.app, cookie, "GET", BUSINESS_ROUTE)).status).toBe(
      200,
    );
    setup.payment.snapshots.set(
      "sub_tenant-a",
      snapshotOf({ status: "past_due" }),
    );

    const webhook = await sendWebhook(setup.app, setup.clock, {
      id: "evt_failed",
      type: "invoice.payment_failed",
      subscription: "sub_tenant-a",
    });

    expect(webhook.ok).toBe(true);
    const business = await call(setup.app, cookie, "GET", BUSINESS_ROUTE);
    expect(business.status).toBe(402);
    expect((await call(setup.app, cookie, "GET", "/api/session")).status).toBe(
      200,
    );
    expect((await call(setup.app, cookie, "GET", "/api/me")).status).toBe(200);
    expect(
      (await call(setup.app, cookie, "GET", "/api/subscription")).status,
    ).toBe(200);
    expect(await accessModeOf(setup, cookie)).toBe("paymentRequired");
  });
});

describe("cancellation", () => {
  it("keeps access until the period end and stops it after", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    setup.payment.snapshots.set(
      "sub_tenant-a",
      snapshotOf({ cancelAtPeriodEnd: true }),
    );
    const cookie = await ownerCookie(setup, "tenant-a");
    const webhook = await sendWebhook(setup.app, setup.clock, {
      id: "evt_cancel",
      type: "customer.subscription.updated",
      subscription: "sub_tenant-a",
    });
    expect(webhook.ok).toBe(true);

    setup.clock.set(new Date(PERIOD_END.getTime() - 60 * 1000));
    expect((await call(setup.app, cookie, "GET", BUSINESS_ROUTE)).status).toBe(
      200,
    );

    setup.clock.set(new Date(PERIOD_END.getTime() + 60 * 1000));
    expect((await call(setup.app, cookie, "GET", BUSINESS_ROUTE)).status).toBe(
      402,
    );
    expect(await accessModeOf(setup, cookie)).toBe("exportOnly");
    expect(
      (await call(setup.app, cookie, "GET", "/api/tenant-export")).status,
    ).toBe(200);
  });
});

describe("exportOnly after the contract ends", () => {
  it("lets only the Owner export the tenant data", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", {
        status: "ended",
        endedAt: NOW,
      }),
    );
    const memberEmail = await seedMember(setup.deps, "tenant-a", [
      "exportTenantData",
    ]);
    const owner = await ownerCookie(setup, "tenant-a");
    const member = await loginAs(setup.app, memberEmail, PASSWORD);

    const ownerExport = await call(
      setup.app,
      owner,
      "GET",
      "/api/tenant-export",
    );
    const memberExport = await call(
      setup.app,
      member,
      "GET",
      "/api/tenant-export",
    );
    const ownerBusiness = await call(setup.app, owner, "GET", BUSINESS_ROUTE);

    expect(ownerExport.status).toBe(200);
    expect(memberExport.status).toBe(402);
    expect(ownerBusiness.status).toBe(402);
  });

  it("keeps the export free of password hashes", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", {
        status: "ended",
        endedAt: NOW,
      }),
    );
    const owner = await ownerCookie(setup, "tenant-a");
    const ownerUser = await setup.deps.userRepository.findUserByEmail(
      ownerEmailOf("tenant-a"),
    );

    const response = await call(setup.app, owner, "GET", "/api/tenant-export");
    const text = await response.text();

    expect(response.status).toBe(200);
    expect(text).not.toContain(ownerUser?.passwordHash ?? "");
    expect(text).not.toContain("passwordHash");
  });

  it("keeps session, me and subscription answering for the member", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", {
        status: "ended",
        endedAt: NOW,
      }),
    );
    const memberEmail = await seedMember(setup.deps, "tenant-a", [
      "exportTenantData",
    ]);
    const member = await loginAs(setup.app, memberEmail, PASSWORD);

    expect((await call(setup.app, member, "GET", "/api/session")).status).toBe(
      200,
    );
    expect((await call(setup.app, member, "GET", "/api/me")).status).toBe(200);
    expect(
      (await call(setup.app, member, "GET", "/api/subscription")).status,
    ).toBe(200);
  });
});

describe("tenant without a subscription and the flag", () => {
  it("lets a tenant without a subscription work as before", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", null);
    const cookie = await ownerCookie(setup, "tenant-a");

    const business = await call(setup.app, cookie, "GET", BUSINESS_ROUTE);
    const subscription = await call(
      setup.app,
      cookie,
      "GET",
      "/api/subscription",
    );
    const body = (await subscription.json()) as {
      subscription: unknown;
      dataDeletionDate: unknown;
      accessMode: string;
    };

    expect(business.status).toBe(200);
    expect(subscription.status).toBe(200);
    expect(body.subscription).toBeNull();
    expect(body.dataDeletionDate).toBeNull();
    expect(body.accessMode).toBe("full");
  });

  it("applies no gate with the flag OFF even when the payment failed", async () => {
    const setup = createSetup({ enabled: false });
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "paymentFailed" }),
    );
    const cookie = await ownerCookie(setup, "tenant-a");

    const business = await call(setup.app, cookie, "GET", BUSINESS_ROUTE);
    const subscription = await call(
      setup.app,
      cookie,
      "GET",
      "/api/subscription",
    );

    expect(business.status).toBe(200);
    expect(subscription.status).toBe(404);
  });
});
