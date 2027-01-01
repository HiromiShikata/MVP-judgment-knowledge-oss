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

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-06-10T00:00:00.000Z");
const PERIOD_START = new Date("2026-06-01T00:00:00.000Z");
const PERIOD_END = new Date("2026-07-01T00:00:00.000Z");
const PASSWORD = "correct-password-123";
const WEBHOOK_SECRET = "whsec_test_signing_secret";
const APP_BASE_URL = "https://app.example";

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

const businessPlan: SubscriptionPlan = {
  code: "business",
  name: "ビジネス",
  description: "大きな組織向けの契約",
  priceTaxIncludedYen: 33000,
  priceTaxExcludedYen: 30000,
  stripePriceId: "price_business_monthly",
  userLimit: 30,
  consultationLimitPerPeriod: 1000,
  documentExtractionLimitPerPeriod: 200,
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

type SentCheckout = Parameters<PaymentPort["createCheckoutSession"]>[0];
type SentPortal = Parameters<PaymentPort["createPortalSession"]>[0];

class FakeStripe implements PaymentPort {
  readonly checkoutInputs: SentCheckout[] = [];
  readonly portalInputs: SentPortal[] = [];
  readonly getSubscriptionCalls: string[] = [];
  readonly snapshots = new Map<string, StripeSubscriptionSnapshot>();
  readonly subscriptionsOfCustomer = new Map<
    string,
    StripeSubscriptionSnapshot[]
  >();
  readonly openCheckoutSessions = new Map<
    string,
    { id: string; url: string; stripePriceId: string | null }[]
  >();
  readonly expiredCheckoutSessionIds: string[] = [];
  readonly openInvoiceUrls = new Map<string, string>();

  async openInvoiceUrl(stripeCustomerId: string): Promise<string | null> {
    return this.openInvoiceUrls.get(stripeCustomerId) ?? null;
  }
  failNextGetSubscription = false;
  private customerCount = 0;

  async listCustomerSubscriptions(
    stripeCustomerId: string,
  ): Promise<StripeSubscriptionSnapshot[]> {
    return this.subscriptionsOfCustomer.get(stripeCustomerId) ?? [];
  }

  async listOpenCheckoutSessions(stripeCustomerId: string) {
    return this.openCheckoutSessions.get(stripeCustomerId) ?? [];
  }

  async expireCheckoutSession(checkoutSessionId: string): Promise<void> {
    this.expiredCheckoutSessionIds.push(checkoutSessionId);
  }

  constructor(private readonly clock: Clock) {}

  async createCustomer(): Promise<string> {
    this.customerCount += 1;
    return `cus_created_${this.customerCount}`;
  }

  async createCheckoutSession(input: SentCheckout): Promise<string> {
    this.checkoutInputs.push(input);
    return `https://checkout.example.test/session/${this.checkoutInputs.length}`;
  }

  async createPortalSession(input: SentPortal): Promise<string> {
    this.portalInputs.push(input);
    return `https://portal.example.test/${input.stripeCustomerId}`;
  }

  async getSubscription(
    stripeSubscriptionId: string,
  ): Promise<StripeSubscriptionSnapshot> {
    this.getSubscriptionCalls.push(stripeSubscriptionId);
    if (this.failNextGetSubscription) {
      this.failNextGetSubscription = false;
      throw new Error("Stripe is unavailable");
    }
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

const createSetup = (
  options: { enabled?: boolean; contactEmail?: string | null } = {},
) => {
  const clock = new InMemoryClock(NOW);
  const payment = new FakeStripe(clock);
  const deps = createInMemoryDependencies({
    clock,
    payment,
    contactEmail: options.contactEmail ?? null,
    paidSaas: {
      enabled: options.enabled ?? true,
      plans: [standardPlan, businessPlan],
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

const ownerEmailOf = (tenantId: string) => `${tenantId}-owner@example.test`;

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

const seedMemberWithPermissions = async (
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

const seedAgreement = async (deps: AppDependencies, tenantId: string) => {
  await deps.termsAgreementRepository.saveTermsAgreement({
    id: `agreement-${tenantId}`,
    tenantId,
    userId: `user-owner-${tenantId}`,
    termsOfServiceVersion: legalVersions.termsOfService,
    privacyPolicyVersion: legalVersions.privacyPolicy,
    agreedAt: NOW,
  });
};

const sign = (rawBody: string, timestampSeconds: number) => {
  const v1 = createHmac("sha256", WEBHOOK_SECRET)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest("hex");
  return `t=${timestampSeconds},v1=${v1}`;
};

const sendWebhook = (
  app: Setup["app"],
  event: { id: string; type: string; subscription: string },
  options: { timestampSeconds?: number; signature?: string; now?: Date } = {},
) => {
  const rawBody = JSON.stringify({
    id: event.id,
    type: event.type,
    data: { object: { id: event.subscription } },
  });
  const timestamp =
    options.timestampSeconds ??
    Math.floor((options.now ?? NOW).getTime() / 1000);
  return app.request(
    new Request(`${APP_BASE_URL}/api/stripe/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": options.signature ?? sign(rawBody, timestamp),
      },
      body: rawBody,
    }),
  );
};

const activeSnapshot = (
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

describe("checkout session", () => {
  it("answers 409 and starts no checkout without an agreement to the current versions", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", {
        status: "pendingPayment",
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        startedAt: null,
      }),
    );
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/checkout-sessions",
      { planCode: standardPlan.code },
    );

    expect(response.status).toBe(409);
    expect(setup.payment.checkoutInputs).toHaveLength(0);
  });

  it.each([
    {
      name: "an active contract",
      status: "active" as const,
    },
    {
      name: "a failed payment on an existing contract",
      status: "paymentFailed" as const,
    },
  ])(
    "answers 409 and starts no second checkout for $name",
    async ({ status }) => {
      const setup = createSetup();
      await seedTenant(
        setup.deps,
        "tenant-a",
        subscriptionOf("tenant-a", { status }),
      );
      await seedAgreement(setup.deps, "tenant-a");
      const cookie = await loginAs(
        setup.app,
        ownerEmailOf("tenant-a"),
        PASSWORD,
      );

      const response = await call(
        setup.app,
        cookie,
        "POST",
        "/api/subscription/checkout-sessions",
        { planCode: standardPlan.code },
      );

      expect(response.status).toBe(409);
      expect(setup.payment.checkoutInputs).toHaveLength(0);
    },
  );

  it("starts a checkout for the chosen plan's monthly price and returns its URL", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", {
        status: "pendingPayment",
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        currentPeriodStart: null,
        currentPeriodEnd: null,
        startedAt: null,
      }),
    );
    await seedAgreement(setup.deps, "tenant-a");
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/checkout-sessions",
      { planCode: businessPlan.code },
    );

    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({
      url: "https://checkout.example.test/session/1",
    });
    expect(setup.payment.checkoutInputs).toHaveLength(1);
    expect(setup.payment.checkoutInputs[0]).toMatchObject({
      tenantId: "tenant-a",
      stripePriceId: businessPlan.stripePriceId,
    });
  });

  it.each([
    {
      name: "checkout",
      method: "POST",
      path: "/api/subscription/checkout-sessions",
      body: { planCode: standardPlan.code },
    },
    {
      name: "customer portal",
      method: "POST",
      path: "/api/subscription/portal-sessions",
      body: undefined,
    },
  ])(
    "answers 403 to $name without manageSubscription",
    async ({ method, path, body }) => {
      const setup = createSetup();
      await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
      await seedAgreement(setup.deps, "tenant-a");
      const memberEmail = await seedMemberWithPermissions(
        setup.deps,
        "tenant-a",
        ["viewJudgmentCases"],
      );
      const cookie = await loginAs(setup.app, memberEmail, PASSWORD);

      const response = await call(setup.app, cookie, method, path, body);

      expect(response.status).toBe(403);
      expect(setup.payment.checkoutInputs).toHaveLength(0);
      expect(setup.payment.portalInputs).toHaveLength(0);
    },
  );
});

describe("checkout with Stripe's own state", () => {
  const pendingSubscription = () =>
    subscriptionOf("tenant-a", {
      status: "pendingPayment",
      stripeSubscriptionId: null,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      startedAt: null,
    });

  it("saves a live Stripe subscription and starts no second checkout", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", pendingSubscription());
    setup.payment.subscriptionsOfCustomer.set("cus_tenant-a", [
      {
        stripeCustomerId: "cus_tenant-a",
        stripeSubscriptionId: "sub_paid",
        status: "active",
        currentPeriodStart: PERIOD_START,
        currentPeriodEnd: PERIOD_END,
        cancelAtPeriodEnd: false,
      },
    ]);
    await seedAgreement(setup.deps, "tenant-a");
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/checkout-sessions",
      { planCode: businessPlan.code },
    );

    expect(response.status).toBe(409);
    expect(setup.payment.checkoutInputs).toHaveLength(0);
    expect(
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      ),
    ).toMatchObject({ status: "active", stripeSubscriptionId: "sub_paid" });
  });

  it("reuses an open checkout session for the same plan", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", pendingSubscription());
    setup.payment.openCheckoutSessions.set("cus_tenant-a", [
      {
        id: "cs_open",
        url: "https://checkout.example.test/open",
        stripePriceId: businessPlan.stripePriceId,
      },
    ]);
    await seedAgreement(setup.deps, "tenant-a");
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/checkout-sessions",
      { planCode: businessPlan.code },
    );

    expect(await response.json()).toEqual({
      url: "https://checkout.example.test/open",
    });
    expect(setup.payment.checkoutInputs).toHaveLength(0);
    expect(setup.payment.expiredCheckoutSessionIds).toHaveLength(0);
  });

  it("expires an open checkout session for another plan before creating a new one", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", pendingSubscription());
    setup.payment.openCheckoutSessions.set("cus_tenant-a", [
      {
        id: "cs_other_plan",
        url: "https://checkout.example.test/other",
        stripePriceId: standardPlan.stripePriceId,
      },
    ]);
    await seedAgreement(setup.deps, "tenant-a");
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/checkout-sessions",
      { planCode: businessPlan.code },
    );

    expect(response.ok).toBe(true);
    expect(setup.payment.expiredCheckoutSessionIds).toEqual(["cs_other_plan"]);
    expect(setup.payment.checkoutInputs).toHaveLength(1);
  });
});

describe("customer portal", () => {
  it("returns a portal URL for the tenant's Stripe customer", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/portal-sessions",
    );

    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({
      url: "https://portal.example.test/cus_tenant-a",
    });
    expect(setup.payment.portalInputs[0]?.stripeCustomerId).toBe(
      "cus_tenant-a",
    );
  });
});

describe("unpaid invoice", () => {
  it("returns the hosted invoice page of the open invoice for a failed payment", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "paymentFailed" }),
    );
    setup.payment.openInvoiceUrls.set(
      "cus_tenant-a",
      "https://invoice.example.test/i/open",
    );
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(
      setup.app,
      cookie,
      "POST",
      "/api/subscription/invoice-url",
    );

    expect(response.ok).toBe(true);
    expect(await response.json()).toEqual({
      url: "https://invoice.example.test/i/open",
    });
  });
});

describe("stripe webhook", () => {
  it("answers 400 to a bad signature and changes no state", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    setup.payment.snapshots.set("sub_tenant-a", activeSnapshot());

    const response = await sendWebhook(
      setup.app,
      { id: "evt_bad", type: "invoice.paid", subscription: "sub_tenant-a" },
      { signature: `t=${Math.floor(NOW.getTime() / 1000)},v1=0000` },
    );

    expect(response.status).toBe(400);
    expect(setup.payment.getSubscriptionCalls).toHaveLength(0);
    const stored =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      );
    expect(stored?.status).toBe("pendingPayment");
  });

  it("answers 400 to a timestamp 301 seconds old", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    setup.payment.snapshots.set("sub_tenant-a", activeSnapshot());

    const response = await sendWebhook(
      setup.app,
      { id: "evt_old", type: "invoice.paid", subscription: "sub_tenant-a" },
      { timestampSeconds: Math.floor(NOW.getTime() / 1000) - 301 },
    );

    expect(response.status).toBe(400);
    expect(setup.payment.getSubscriptionCalls).toHaveLength(0);
  });

  it("accepts a timestamp 299 seconds old", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    setup.payment.snapshots.set("sub_tenant-a", activeSnapshot());

    const response = await sendWebhook(
      setup.app,
      { id: "evt_recent", type: "invoice.paid", subscription: "sub_tenant-a" },
      { timestampSeconds: Math.floor(NOW.getTime() / 1000) - 299 },
    );

    expect(response.ok).toBe(true);
  });

  it("handles the same event once when it is delivered twice", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    setup.payment.snapshots.set("sub_tenant-a", activeSnapshot());
    const event = {
      id: "evt_twice",
      type: "invoice.paid",
      subscription: "sub_tenant-a",
    };

    const first = await sendWebhook(setup.app, event);
    const second = await sendWebhook(setup.app, event);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(setup.payment.getSubscriptionCalls).toHaveLength(1);
  });

  it("ends in the state payment.getSubscription returns when events arrive out of order", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    setup.payment.snapshots.set(
      "sub_tenant-a",
      activeSnapshot({
        currentPeriodEnd: new Date("2026-08-01T00:00:00.000Z"),
      }),
    );

    const newer = await sendWebhook(setup.app, {
      id: "evt_newer",
      type: "customer.subscription.deleted",
      subscription: "sub_tenant-a",
    });
    const older = await sendWebhook(setup.app, {
      id: "evt_older",
      type: "invoice.paid",
      subscription: "sub_tenant-a",
    });

    expect(newer.ok).toBe(true);
    expect(older.ok).toBe(true);
    const stored =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      );
    expect(stored?.status).toBe("active");
    expect(stored?.currentPeriodEnd).toEqual(
      new Date("2026-08-01T00:00:00.000Z"),
    );
  });

  it("answers 500 when handling fails and applies the event when it is retried", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "pendingPayment" }),
    );
    setup.payment.snapshots.set("sub_tenant-a", activeSnapshot());
    setup.payment.failNextGetSubscription = true;
    const event = {
      id: "evt_retry",
      type: "invoice.paid",
      subscription: "sub_tenant-a",
    };

    const failed = await sendWebhook(setup.app, event);
    const retried = await sendWebhook(setup.app, event);

    expect(failed.status).toBe(500);
    expect(retried.ok).toBe(true);
    expect(setup.payment.getSubscriptionCalls).toHaveLength(2);
    const stored =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      );
    expect(stored?.status).toBe("active");
  });
});

describe("GET /api/subscription shows the contact address", () => {
  it("answers the configured contact address to the Owner of the tenant", async () => {
    const setup = createSetup({ contactEmail: "support@example.test" });
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    const cookie = await loginAs(setup.app, ownerEmailOf("tenant-a"), PASSWORD);

    const response = await call(setup.app, cookie, "GET", "/api/subscription");

    expect(await response.json()).toMatchObject({
      contactEmail: "support@example.test",
    });
  });
});

describe("GET /api/subscription dates", () => {
  const fetchSubscription = async (setup: Setup, tenantId: string) => {
    const cookie = await loginAs(setup.app, ownerEmailOf(tenantId), PASSWORD);
    const response = await call(setup.app, cookie, "GET", "/api/subscription");
    expect(response.status).toBe(200);
    return (await response.json()) as {
      subscription: {
        startedAt: string;
        currentPeriodEnd: string;
        endedAt: string | null;
      };
      dataDeletionDate: string | null;
      accessMode: string;
    };
  };

  it("shows the start and end of the period, with no deletion date while the contract continues", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));

    const body = await fetchSubscription(setup, "tenant-a");

    expect(Date.parse(body.subscription.startedAt)).toBe(
      PERIOD_START.getTime(),
    );
    expect(Date.parse(body.subscription.currentPeriodEnd)).toBe(
      PERIOD_END.getTime(),
    );
    expect(body.dataDeletionDate).toBeNull();
    expect(body.accessMode).toBe("full");
  });

  it("shows the deletion date 90 days after the period end when the contract is cancelled", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { cancelAtPeriodEnd: true }),
    );

    const body = await fetchSubscription(setup, "tenant-a");

    expect(Date.parse(body.dataDeletionDate ?? "")).toBe(
      PERIOD_END.getTime() + 90 * DAY,
    );
  });

  it("shows the deletion date 90 days after the end when the contract has ended", async () => {
    const setup = createSetup();
    const endedAt = new Date("2026-06-20T00:00:00.000Z");
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { status: "ended", endedAt }),
    );

    const body = await fetchSubscription(setup, "tenant-a");

    expect(Date.parse(body.subscription.endedAt ?? "")).toBe(endedAt.getTime());
    expect(Date.parse(body.dataDeletionDate ?? "")).toBe(
      endedAt.getTime() + 90 * DAY,
    );
  });
});

describe("tenant isolation", () => {
  it("shows each tenant only its own subscription", async () => {
    const setup = createSetup();
    await seedTenant(
      setup.deps,
      "tenant-a",
      subscriptionOf("tenant-a", { planCode: "standard" }),
    );
    await seedTenant(
      setup.deps,
      "tenant-b",
      subscriptionOf("tenant-b", {
        planCode: "business",
        stripeCustomerId: "cus_only_b",
        stripeSubscriptionId: "sub_only_b",
      }),
    );

    const cookieA = await loginAs(
      setup.app,
      ownerEmailOf("tenant-a"),
      PASSWORD,
    );
    const bodyA = await (
      await call(setup.app, cookieA, "GET", "/api/subscription")
    ).text();

    expect(bodyA).toContain("tenant-a");
    expect(bodyA).not.toContain("tenant-b");
    expect(bodyA).not.toContain("sub_only_b");
    expect(bodyA).not.toContain("cus_only_b");
  });

  it("applies a webhook of tenant B to tenant B only", async () => {
    const setup = createSetup();
    await seedTenant(setup.deps, "tenant-a", subscriptionOf("tenant-a"));
    await seedTenant(
      setup.deps,
      "tenant-b",
      subscriptionOf("tenant-b", {
        status: "pendingPayment",
        stripeSubscriptionId: "sub_only_b",
      }),
    );
    setup.payment.snapshots.set(
      "sub_only_b",
      activeSnapshot({ stripeSubscriptionId: "sub_only_b" }),
    );

    const response = await sendWebhook(setup.app, {
      id: "evt_b",
      type: "invoice.paid",
      subscription: "sub_only_b",
    });

    expect(response.ok).toBe(true);
    expect(setup.payment.getSubscriptionCalls).toEqual(["sub_only_b"]);
    const storedB =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-b",
      );
    const storedA =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        "tenant-a",
      );
    expect(storedB?.status).toBe("active");
    expect(storedA?.status).toBe("active");
    expect(storedA?.stripeSubscriptionId).toBe("sub_tenant-a");
  });
});
