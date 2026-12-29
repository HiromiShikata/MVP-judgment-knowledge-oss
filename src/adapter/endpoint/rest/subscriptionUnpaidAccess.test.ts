import { describe, expect, it } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  AppDependencies,
  ConsultationMatchingPort,
  DocumentExtractionPort,
} from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call, loginAs } from "./testSupport/apiFixture.js";

const ownerEmail = "owner@example.com";
const ownerPassword = "owner-password-123";
const now = new Date("2026-12-28T09:00:00.000Z");
const periodStart = new Date("2026-12-01T00:00:00.000Z");
const periodEnd = new Date("2027-01-01T00:00:00.000Z");

const plan: SubscriptionPlan = {
  code: "standard",
  name: "スタンダード",
  description: "テスト用の plan",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_standard",
  userLimit: 5,
  consultationLimitPerPeriod: 2,
  documentExtractionLimitPerPeriod: 1,
};

const paidSaasConfig: AppDependencies["paidSaas"] = {
  enabled: true,
  plans: [plan],
  appBaseUrl: "https://app.example",
  errorNotificationTo: null,
  productName: "判断ナレッジ",
  tenantDataDeletionEnabled: false,
  legalVersions: {
    termsOfService: "terms-test",
    privacyPolicy: "privacy-test",
    commercialTransactions: "commercial-test",
  },
};

const matchingStub: ConsultationMatchingPort = {
  async rankJudgmentCases() {
    return [];
  },
};

const extractionStub: DocumentExtractionPort = {
  async extractJudgmentCases() {
    return [];
  },
};

const subscriptionOf = (
  overrides: Partial<TenantSubscription>,
): TenantSubscription => ({
  tenantId: "tenant-a",
  planCode: plan.code,
  status: "pendingPayment",
  stripeCustomerId: "cus_tenant-a",
  stripeSubscriptionId: null,
  currentPeriodStart: null,
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  startedAt: null,
  endedAt: null,
  dataDeletedAt: null,
  ...overrides,
});

const setUp = async (subscription: Partial<TenantSubscription>) => {
  const clock = new InMemoryClock(new Date(now));
  const dependencies = createInMemoryDependencies({
    clock,
    mail: new InMemoryMailSender(),
    paidSaas: paidSaasConfig,
    consultationMatching: matchingStub,
    documentExtraction: extractionStub,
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
    ownerUser: {
      email: ownerEmail,
      name: "オーナー",
      password: ownerPassword,
    },
    seedJudgmentCases: [],
  });
  await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
    subscriptionOf(subscription),
  );
  const app = createApp(dependencies);
  const cookie = await loginAs(app, ownerEmail, ownerPassword);
  return { app, cookie };
};

const consult = (app: ReturnType<typeof createApp>, cookie: string) =>
  call(app, cookie, "POST", "/api/consultations", {
    situation: "判断に迷う相談",
  });

describe("AI use before the first payment", () => {
  it("answers 402 through HTTP when the subscription has no billing period", async () => {
    const { app, cookie } = await setUp({
      status: "pendingPayment",
      currentPeriodStart: null,
      currentPeriodEnd: null,
    });
    const response = await consult(app, cookie);
    expect(response.status).toBe(402);
    expect(await response.json()).toEqual({ error: "Payment required" });
  });

  it("answers 503 through HTTP instead of unlimited use when an active subscription has no billing period", async () => {
    const { app, cookie } = await setUp({
      status: "active",
      stripeSubscriptionId: "sub_tenant-a",
      currentPeriodStart: null,
      currentPeriodEnd: null,
      startedAt: periodStart,
    });
    const response = await consult(app, cookie);
    expect(response.status).toBe(503);
  });
});

describe("routes that stay reachable without a paid contract", () => {
  it.each([
    {
      name: "paymentRequired",
      subscription: { status: "pendingPayment" as const },
    },
    {
      name: "exportOnly",
      subscription: {
        status: "ended" as const,
        startedAt: periodStart,
        endedAt: periodEnd,
      },
    },
  ])(
    "keeps password reset, signup, TOTP and the account routes answering for $name",
    async ({ subscription }) => {
      const { app, cookie } = await setUp(subscription);

      const passwordReset = await call(
        app,
        "",
        "POST",
        "/api/public/password-reset-requests",
        { email: ownerEmail },
      );
      const signupRequest = await call(
        app,
        "",
        "POST",
        "/api/public/signup-requests",
        { email: "new-owner@example.com" },
      );
      const totpEnrollment = await call(app, cookie, "POST", "/api/me/totp");
      const totpChallenge = await call(app, "", "POST", "/api/session/totp", {
        challengeToken: "unknown-challenge",
        code: "000000",
      });
      const session = await call(app, cookie, "GET", "/api/session");
      const me = await call(app, cookie, "GET", "/api/me");
      const subscriptionView = await call(
        app,
        cookie,
        "GET",
        "/api/subscription",
      );

      expect(passwordReset.status).toBe(202);
      expect(signupRequest.status).toBe(202);
      expect(totpEnrollment.status).toBe(200);
      expect(totpChallenge.status).toBe(401);
      expect(session.status).toBe(200);
      expect(me.status).toBe(200);
      expect(subscriptionView.status).toBe(200);
    },
  );
});

describe("GET /api/subscription usage", () => {
  it("reports the number of users of the tenant", async () => {
    const { app, cookie } = await setUp({
      status: "active",
      stripeSubscriptionId: "sub_tenant-a",
      currentPeriodStart: periodStart,
      currentPeriodEnd: periodEnd,
      startedAt: periodStart,
    });
    const response = await call(app, cookie, "GET", "/api/subscription");
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      usage: { userCount: number };
    };
    expect(body.usage.userCount).toBe(1);
  });
});
