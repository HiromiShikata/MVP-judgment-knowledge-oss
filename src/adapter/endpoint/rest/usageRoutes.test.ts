import { describe, expect, it } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { TenantSubscription } from "../../../domain/entity/TenantSubscription.js";
import type {
  AppDependencies,
  ConsultationMatchingPort,
  DocumentExtractionPort,
} from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { AiDailyLimitExceededError } from "../../external/AiDailyLimitExceededError.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryFeatureFlagRepository } from "../../repository/InMemoryFeatureFlagRepository.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call, loginAs } from "./testSupport/apiFixture.js";

const ownerEmail = "owner@example.com";
const ownerPassword = "owner-password-123";
const startedAt = new Date("2026-12-28T09:00:00.000Z");
const periodStart = new Date("2026-12-28T00:00:00.000Z");
const periodEnd = new Date("2027-01-28T00:00:00.000Z");
const nextPeriodStart = new Date("2027-01-28T00:00:00.000Z");
const nextPeriodEnd = new Date("2027-02-28T00:00:00.000Z");
const renewalDatePattern = /2027\D+0?1\D+0?28/u;
const secondRenewalDatePattern = /2027\D+0?2\D+0?28/u;

const limitedPlan: SubscriptionPlan = {
  code: "limited",
  name: "上限付き",
  description: "テスト用の plan",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_limited",
  userLimit: 2,
  consultationLimitPerPeriod: 2,
  documentExtractionLimitPerPeriod: 1,
};

const paidSaasConfig = (enabled: boolean): AppDependencies["paidSaas"] => ({
  enabled,
  plans: [limitedPlan],
  appBaseUrl: "https://app.example",
  errorNotificationTo: null,
  productName: "判断ナレッジ",
  tenantDataDeletionEnabled: false,
  legalVersions: {
    termsOfService: "terms-test",
    privacyPolicy: "privacy-test",
    commercialTransactions: "commercial-test",
  },
});

const subscriptionFor = (
  tenantId: string,
  start: Date,
  end: Date,
): TenantSubscription => ({
  tenantId,
  planCode: limitedPlan.code,
  status: "active",
  stripeCustomerId: `cus_${tenantId}`,
  stripeSubscriptionId: `sub_${tenantId}`,
  currentPeriodStart: start,
  currentPeriodEnd: end,
  cancelAtPeriodEnd: false,
  startedAt: start,
  endedAt: null,
  dataDeletedAt: null,
});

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

const bootstrapOwner = (
  dependencies: AppDependencies,
  tenantId: string,
  ownerEmailForTenant: string,
) =>
  bootstrapTenant(dependencies, {
    tenantId,
    tenantName: `テナント${tenantId}`,
    loginMethods: ["password"],
    superAdmin: {
      email: "admin@example.com",
      name: "管理者",
      password: "correct-password-123",
    },
    ownerUser: {
      email: ownerEmailForTenant,
      name: "オーナー",
      password: ownerPassword,
    },
    seedJudgmentCases: [],
  });

const setUp = async (
  options: {
    paidSaas?: boolean;
    subscribed?: boolean;
    consultationMatching?: ConsultationMatchingPort;
    documentExtraction?: DocumentExtractionPort;
  } = {},
) => {
  const clock = new InMemoryClock(new Date(startedAt));
  const dependencies = createInMemoryDependencies({
    clock,
    mail: new InMemoryMailSender(),
    paidSaas: paidSaasConfig(options.paidSaas ?? true),
    consultationMatching: options.consultationMatching ?? matchingStub,
    documentExtraction: options.documentExtraction ?? extractionStub,
  });
  await bootstrapOwner(dependencies, "tenant-a", ownerEmail);
  await dependencies.organizationRepository.saveOrganization({
    id: "org-owner",
    tenantId: "tenant-a",
    name: "組織",
  });
  const owner = await dependencies.userRepository.findUserByEmail(ownerEmail);
  if (!owner) throw new Error("Owner not found");
  owner.organizationIds = ["org-owner"];
  owner.viewableOrganizationIds = ["org-owner"];
  await dependencies.userRepository.updateUser(owner);
  if (options.subscribed ?? true) {
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscriptionFor("tenant-a", periodStart, periodEnd),
    );
  }
  const app = createApp(
    Object.assign(dependencies, {
      featureFlagRepository: new InMemoryFeatureFlagRepository(
        new Map([["document_extraction", true]]),
      ),
    }),
  );
  const cookie = await loginAs(app, ownerEmail, ownerPassword);
  return { app, cookie, dependencies, clock };
};

const addUser = async (
  app: ReturnType<typeof createApp>,
  cookie: string,
  email: string,
) => {
  const role = await call(app, cookie, "POST", "/api/roles", {
    name: `role-${email}`,
    permissions: ["consult"],
  });
  expect(role.ok).toBe(true);
  const { id } = (await role.json()) as { id: string };
  return call(app, cookie, "POST", "/api/users", {
    email,
    name: email,
    roleIds: [id],
    organizationIds: [],
    viewableOrganizationIds: [],
    password: "viewer-password-123",
  });
};

const consult = (app: ReturnType<typeof createApp>, cookie: string) =>
  call(app, cookie, "POST", "/api/consultations", {
    situation: "判断に迷う相談",
  });

const registerDocument = async (
  app: ReturnType<typeof createApp>,
  cookie: string,
  title: string,
) => {
  const response = await call(app, cookie, "POST", "/api/documents", {
    title,
    url: `https://example.test/${title}.pdf`,
  });
  expect(response.status).toBe(201);
  const { id } = (await response.json()) as { id: string };
  return id;
};

const extract = (
  app: ReturnType<typeof createApp>,
  cookie: string,
  documentId: string,
) => call(app, cookie, "POST", `/api/documents/${documentId}/extractions`);

const expectLimitRefusal = async (
  response: Response,
  limitName: string,
  renewalPattern: RegExp = renewalDatePattern,
) => {
  expect(response.status).toBe(409);
  const { error } = (await response.json()) as { error: string };
  expect(error).toContain("上限");
  expect(error).toContain(limitName);
  expect(error).toMatch(renewalPattern);
};

describe("user limit", () => {
  it("refuses adding a user beyond userLimit while existing users keep working", async () => {
    const { app, cookie } = await setUp();
    expect((await addUser(app, cookie, "member@example.com")).status).toBe(201);
    await expectLimitRefusal(
      await addUser(app, cookie, "extra@example.com"),
      "利用者",
    );
    expect((await call(app, cookie, "GET", "/api/me")).status).toBe(200);
    const memberCookie = await loginAs(
      app,
      "member@example.com",
      "viewer-password-123",
    );
    expect(memberCookie).toContain("session=");
    expect((await call(app, memberCookie, "GET", "/api/me")).status).toBe(200);
  });
});

describe("consultation limit", () => {
  it("stops exactly at the limit for the period", async () => {
    const { app, cookie } = await setUp();
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    await expectLimitRefusal(await consult(app, cookie), "相談");
    await expectLimitRefusal(await consult(app, cookie), "相談");
  });

  it("works again when the period changes", async () => {
    const { app, cookie, dependencies, clock } = await setUp();
    await consult(app, cookie);
    await consult(app, cookie);
    await expectLimitRefusal(await consult(app, cookie), "相談");
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscriptionFor("tenant-a", nextPeriodStart, nextPeriodEnd),
    );
    clock.set(new Date("2027-01-28T09:00:00.000Z"));
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    await expectLimitRefusal(
      await consult(app, cookie),
      "相談",
      secondRenewalDatePattern,
    );
  });

  it("does not count a failed AI call", async () => {
    let attempts = 0;
    const flakyMatching: ConsultationMatchingPort = {
      async rankJudgmentCases() {
        attempts += 1;
        if (attempts === 1) throw new Error("AI service unavailable");
        return [];
      },
    };
    const { app, cookie } = await setUp({
      consultationMatching: flakyMatching,
    });
    const failed = await consult(app, cookie);
    expect(failed.status).not.toBe(201);
    expect(failed.status).not.toBe(409);
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    await expectLimitRefusal(await consult(app, cookie), "相談");
  });

  it("keeps other operations going after the limit is reached", async () => {
    const { app, cookie } = await setUp();
    await consult(app, cookie);
    await consult(app, cookie);
    await expectLimitRefusal(await consult(app, cookie), "相談");
    expect((await call(app, cookie, "GET", "/api/judgment-cases")).status).toBe(
      200,
    );
    expect((await call(app, cookie, "GET", "/api/me")).status).toBe(200);
    await registerDocument(app, cookie, "上限後の資料");
  });

  it("gives one success to two parallel requests at the last free slot", async () => {
    const { app, cookie } = await setUp();
    expect((await consult(app, cookie)).status).toBe(201);
    const statuses = await Promise.all([
      consult(app, cookie).then((response) => response.status),
      consult(app, cookie).then((response) => response.status),
    ]);
    expect(statuses.sort()).toEqual([201, 409]);
  });
});

describe("document extraction limit", () => {
  it.each(["success", "failure", "duplicate", "daily-limit"] as const)(
    "records usage only for a successful extraction: %s",
    async (outcome) => {
      const { app, cookie, dependencies } = await setUp({
        documentExtraction: {
          async extractJudgmentCases() {
            if (outcome === "failure") throw new Error("unavailable");
            if (outcome === "daily-limit")
              throw new AiDailyLimitExceededError(
                new Date("2026-12-29T00:00:00Z"),
              );
            return [];
          },
        },
      });
      const id = await registerDocument(app, cookie, "使用量検証");
      if (outcome === "duplicate")
        await dependencies.documentRepository.startDocumentExtraction(
          "tenant-a",
          id,
          new Date(),
          false,
        );
      const response = await extract(app, cookie, id);
      expect(response.status).toBe(
        { success: 200, failure: 502, duplicate: 409, "daily-limit": 429 }[
          outcome
        ],
      );
      const usage =
        await dependencies.tenantUsageRepository.findTenantUsagePeriod(
          "tenant-a",
          periodStart,
        );
      expect(usage?.documentExtractionCount).toBe(
        outcome === "success" ? 1 : 0,
      );
    },
  );
  it("stops exactly at the limit for the period", async () => {
    const { app, cookie } = await setUp();
    const first = await registerDocument(app, cookie, "資料一");
    const second = await registerDocument(app, cookie, "資料二");
    expect((await extract(app, cookie, first)).status).toBe(200);
    await expectLimitRefusal(await extract(app, cookie, second), "資料");
    await expectLimitRefusal(await extract(app, cookie, first), "資料");
  });

  it("works again when the period changes", async () => {
    const { app, cookie, dependencies, clock } = await setUp();
    const first = await registerDocument(app, cookie, "資料一");
    const second = await registerDocument(app, cookie, "資料二");
    expect((await extract(app, cookie, first)).status).toBe(200);
    await expectLimitRefusal(await extract(app, cookie, second), "資料");
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscriptionFor("tenant-a", nextPeriodStart, nextPeriodEnd),
    );
    clock.set(new Date("2027-01-28T09:00:00.000Z"));
    expect((await extract(app, cookie, second)).status).toBe(200);
  });

  it("does not count a failed AI call", async () => {
    let attempts = 0;
    const flakyExtraction: DocumentExtractionPort = {
      async extractJudgmentCases() {
        attempts += 1;
        if (attempts === 1) throw new Error("AI service unavailable");
        return [];
      },
    };
    const { app, cookie } = await setUp({
      documentExtraction: flakyExtraction,
    });
    const first = await registerDocument(app, cookie, "資料一");
    const second = await registerDocument(app, cookie, "資料二");
    const failed = await extract(app, cookie, first);
    expect(failed.status).not.toBe(200);
    expect(failed.status).not.toBe(409);
    expect((await extract(app, cookie, second)).status).toBe(200);
    await expectLimitRefusal(await extract(app, cookie, first), "資料");
  });

  it("gives one success to two parallel extractions at the last free slot", async () => {
    const { app, cookie } = await setUp();
    const first = await registerDocument(app, cookie, "資料一");
    const second = await registerDocument(app, cookie, "資料二");
    const statuses = await Promise.all([
      extract(app, cookie, first).then((response) => response.status),
      extract(app, cookie, second).then((response) => response.status),
    ]);
    expect(statuses.sort()).toEqual([200, 409]);
  });
});

describe("no limits", () => {
  it("does not limit a tenant without a subscription even with the flag ON", async () => {
    const { app, cookie } = await setUp({ subscribed: false });
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    const document = await registerDocument(app, cookie, "無制限の資料");
    expect((await extract(app, cookie, document)).status).toBe(200);
    expect((await extract(app, cookie, document)).status).toBe(200);
    expect((await addUser(app, cookie, "one@example.com")).status).toBe(201);
    expect((await addUser(app, cookie, "two@example.com")).status).toBe(201);
    expect((await addUser(app, cookie, "three@example.com")).status).toBe(201);
  });

  it("does not limit any tenant when the flag is OFF, even with a subscription", async () => {
    const { app, cookie } = await setUp({ paidSaas: false });
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    expect((await consult(app, cookie)).status).toBe(201);
    const document = await registerDocument(app, cookie, "フラグOFFの資料");
    expect((await extract(app, cookie, document)).status).toBe(200);
    expect((await extract(app, cookie, document)).status).toBe(200);
    expect((await addUser(app, cookie, "one@example.com")).status).toBe(201);
    expect((await addUser(app, cookie, "two@example.com")).status).toBe(201);
  });
});

describe("tenant isolation of usage", () => {
  it("does not count tenant A's use against tenant B", async () => {
    const { app, cookie, dependencies } = await setUp();
    await bootstrapOwner(dependencies, "tenant-b", "owner-b@example.com");
    await dependencies.tenantSubscriptionRepository.saveTenantSubscription(
      subscriptionFor("tenant-b", periodStart, periodEnd),
    );
    await consult(app, cookie);
    await consult(app, cookie);
    await expectLimitRefusal(await consult(app, cookie), "相談");
    const cookieB = await loginAs(app, "owner-b@example.com", ownerPassword);
    expect(cookieB).toContain("session=");
    expect((await consult(app, cookieB)).status).toBe(201);
    expect((await consult(app, cookieB)).status).toBe(201);
    await expectLimitRefusal(await consult(app, cookieB), "相談");
  });
});
