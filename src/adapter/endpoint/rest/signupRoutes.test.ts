import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type {
  LegalVersions,
  MailMessage,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryLegalDocuments } from "../../repository/InMemoryLegalDocuments.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call, loginAs } from "./testSupport/apiFixture.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const START = new Date("2026-06-01T00:00:00.000Z");
const APP_BASE_URL = "https://app.example";
const NEW_EMAIL = "new-tenant@example.test";
const REGISTERED_EMAIL = "registered-tenant@example.test";
const VALID_PASSWORD = "correct-password-123";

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

const completeLegalDocuments = () =>
  new InMemoryLegalDocuments({
    termsOfService: {
      version: legalVersions.termsOfService,
      bodyMarkdown: "# 利用規約",
    },
    privacyPolicy: {
      version: legalVersions.privacyPolicy,
      bodyMarkdown: "# プライバシーポリシー",
    },
    commercialTransactions: {
      version: legalVersions.commercialTransactions,
      bodyMarkdown: "# 特定商取引法に基づく表記",
    },
  });

type SetupOptions = {
  enabled?: boolean;
  plans?: SubscriptionPlan[];
  versions?: LegalVersions;
  documents?: InMemoryLegalDocuments;
  contactEmail?: string | null;
};

const createSetup = (options: SetupOptions = {}) => {
  const clock = new InMemoryClock(START);
  const mail = new InMemoryMailSender();
  const deps = createInMemoryDependencies({
    clock,
    mail,
    contactEmail: options.contactEmail ?? null,
    legalDocuments: options.documents ?? completeLegalDocuments(),
    paidSaas: {
      enabled: options.enabled ?? true,
      plans: options.plans ?? [standardPlan],
      appBaseUrl: APP_BASE_URL,
      errorNotificationTo: null,
      productName: "判断ナレッジ",
      tenantDataDeletionEnabled: false,
      legalVersions: options.versions ?? legalVersions,
    },
  });
  return { app: createApp(deps), clock, mail, deps };
};

type Setup = ReturnType<typeof createSetup>;

const lastMail = (mail: InMemoryMailSender): MailMessage => {
  const message = mail.sent[mail.sent.length - 1];
  if (message === undefined) throw new Error("No mail was sent");
  return message;
};

const tokenFromMail = (text: string): string => {
  const token = /token=([A-Za-z0-9_-]+)/u.exec(text)?.[1];
  if (token === undefined) throw new Error("The mail has no token");
  return token;
};

const requestSignup = (app: Setup["app"], email: string) =>
  call(app, "", "POST", "/api/public/signup-requests", { email });

const issueToken = async (setup: Setup, email: string): Promise<string> => {
  const response = await requestSignup(setup.app, email);
  expect(response.status).toBe(202);
  return tokenFromMail(lastMail(setup.mail).text);
};

const completeSignup = (
  app: Setup["app"],
  token: string,
  overrides: {
    password?: string;
    tenantName?: string;
    termsOfServiceVersion?: string;
    privacyPolicyVersion?: string;
  } = {},
) =>
  call(app, "", "POST", "/api/public/signups", {
    token,
    tenantName: overrides.tenantName ?? "テスト株式会社",
    userName: "テスト利用者",
    password: overrides.password ?? VALID_PASSWORD,
    termsOfServiceVersion:
      overrides.termsOfServiceVersion ?? legalVersions.termsOfService,
    privacyPolicyVersion:
      overrides.privacyPolicyVersion ?? legalVersions.privacyPolicy,
  });

const signUp = async (setup: Setup, email: string): Promise<string> => {
  const token = await issueToken(setup, email);
  const response = await completeSignup(setup.app, token);
  expect(response.status).toBe(201);
  return response.headers.get("set-cookie") ?? "";
};

const agreeTo = (
  app: Setup["app"],
  cookie: string,
  versions: { termsOfServiceVersion: string; privacyPolicyVersion: string },
) => call(app, cookie, "POST", "/api/subscription/terms-agreements", versions);

describe("signup offering shows the contact address", () => {
  it("answers the configured contact address with the plans", async () => {
    const setup = createSetup({ contactEmail: "support@example.test" });

    const response = await call(setup.app, "", "GET", "/api/public/plans");

    expect(await response.json()).toMatchObject({
      contactEmail: "support@example.test",
    });
  });

  it("answers null when no contact address is configured", async () => {
    const setup = createSetup();

    const response = await call(setup.app, "", "GET", "/api/public/plans");

    expect(await response.json()).toMatchObject({ contactEmail: null });
  });
});

describe("signup request", () => {
  it("answers 202 with the same body for a new address and a registered address", async () => {
    const setup = createSetup();
    await signUp(setup, REGISTERED_EMAIL);

    const newAddress = await requestSignup(setup.app, NEW_EMAIL);
    const registered = await requestSignup(setup.app, REGISTERED_EMAIL);

    expect(newAddress.status).toBe(202);
    expect(registered.status).toBe(202);
    expect(await registered.json()).toEqual(await newAddress.json());
  });

  it("sends a verification link with the token to a new address", async () => {
    const setup = createSetup();

    const response = await requestSignup(setup.app, NEW_EMAIL);

    expect(response.status).toBe(202);
    expect(setup.mail.sent).toHaveLength(1);
    const message = lastMail(setup.mail);
    expect(message.to).toBe(NEW_EMAIL);
    expect(message.subject.trim()).not.toBe("");
    expect(message.text).toContain(`${APP_BASE_URL}/signup/verify?token=`);
  });

  it("sends a login link, not a verification link, to a registered address", async () => {
    const setup = createSetup();
    await signUp(setup, REGISTERED_EMAIL);
    setup.mail.sent.length = 0;

    const response = await requestSignup(setup.app, REGISTERED_EMAIL);

    expect(response.status).toBe(202);
    expect(setup.mail.sent).toHaveLength(1);
    const message = lastMail(setup.mail);
    expect(message.to).toBe(REGISTERED_EMAIL);
    expect(message.text).toContain(APP_BASE_URL);
    expect(message.text).not.toContain("signup/verify");
  });

  it("stores only the SHA-256 of the token and expires it 24 hours after the request", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);

    const stored =
      await setup.deps.signupRequestRepository.findSignupRequestByTokenHash(
        createHash("sha256").update(token).digest("hex"),
      );
    const rawToken =
      await setup.deps.signupRequestRepository.findSignupRequestByTokenHash(
        token,
      );

    expect(stored?.expiresAt).toEqual(new Date(START.getTime() + DAY));
    expect(stored?.consumedAt).toBeNull();
    expect(rawToken).toBeNull();
  });
});

describe("signup token", () => {
  it("accepts the token 23 hours 59 minutes after the request", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);
    setup.clock.set(new Date(START.getTime() + 23 * HOUR + 59 * 60 * 1000));

    const response = await completeSignup(setup.app, token);

    expect(response.status).toBe(201);
  });

  it("refuses the token 24 hours and 1 minute after the request", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);
    setup.clock.set(new Date(START.getTime() + DAY + 60 * 1000));

    const response = await completeSignup(setup.app, token);

    expect(response.status).toBe(400);
    expect(await response.json()).toHaveProperty("error");
  });

  it("refuses the token the second time", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);
    expect((await completeSignup(setup.app, token)).status).toBe(201);

    const second = await completeSignup(setup.app, token, {
      tenantName: "別の株式会社",
    });

    expect(second.status).toBe(400);
  });

  it("accepts exactly one of two parallel requests that carry the same token", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);

    const responses = await Promise.all([
      completeSignup(setup.app, token, { tenantName: "並行A株式会社" }),
      completeSignup(setup.app, token, { tenantName: "並行B株式会社" }),
    ]);

    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 400,
    ]);
  });
});

describe("signup password", () => {
  it.each([
    { name: "11 characters", password: "abcdefghijk", status: 400 },
    { name: "12 characters", password: "abcdefghijkl", status: 201 },
  ])(
    "answers $status for a password of $name",
    async ({ password, status }) => {
      const setup = createSetup();
      const token = await issueToken(setup, NEW_EMAIL);

      const response = await completeSignup(setup.app, token, { password });

      expect(response.status).toBe(status);
    },
  );

  it("creates no user when the password is too short", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);

    await completeSignup(setup.app, token, { password: "short" });

    expect(
      await setup.deps.userRepository.findUserByEmail(NEW_EMAIL),
    ).toBeNull();
  });
});

describe("signup creates the tenant, the Owner and the first user", () => {
  it("creates the tenant with the entered name", async () => {
    const setup = createSetup();
    const cookie = await signUp(setup, NEW_EMAIL);

    const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
    expect(user?.tenantId).not.toBeNull();
    const tenant = await setup.deps.tenantRepository.findTenantById(
      user?.tenantId ?? "",
    );
    expect(tenant?.name).toBe("テスト株式会社");
    expect(cookie).not.toBe("");
  });

  it("gives the first user the Owner role with every permission of a tenant owner", async () => {
    const setup = createSetup();
    await signUp(setup, NEW_EMAIL);

    const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
    const roles = await setup.deps.roleRepository.listRoles(
      user?.tenantId ?? null,
    );
    const owner = roles.find((role) => role.name === "Owner");

    expect(user?.roleIds).toContain(owner?.id);
    expect(owner?.kind).toBe("owner");
    expect([...(owner?.permissions ?? [])].sort()).toEqual(
      [
        "consult",
        "exportTenantData",
        "manageOrganizations",
        "manageSubscription",
        "manageTenantSettings",
        "manageUsers",
        "recordJudgment",
        "registerDocuments",
        "viewAuditLog",
        "viewJudgmentCases",
        "viewJudgmentCriteria",
      ].sort(),
    );
  });

  it("creates a pendingPayment subscription for the plan", async () => {
    const setup = createSetup();
    await signUp(setup, NEW_EMAIL);

    const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
    const subscription =
      await setup.deps.tenantSubscriptionRepository.findTenantSubscription(
        user?.tenantId ?? "",
      );

    expect(subscription?.status).toBe("pendingPayment");
    expect(subscription?.planCode).toBeNull();
    expect(subscription?.stripeSubscriptionId).toBeNull();
  });

  it("answers the signup with a session cookie that signs in the new user", async () => {
    const setup = createSetup();
    await signUp(setup, NEW_EMAIL);

    const cookie = await loginAs(setup.app, NEW_EMAIL, VALID_PASSWORD);

    expect(cookie).not.toBe("");
  });
});

describe("signup records the consent in the same step as the company and the first user", () => {
  it("stores the versions, the user and the time of the consent when the signup succeeds", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);
    const agreedAt = new Date("2026-06-01T01:04:05.000Z");
    setup.clock.set(agreedAt);

    const response = await completeSignup(setup.app, token);

    expect(response.status).toBe(201);
    const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
    const agreements =
      await setup.deps.termsAgreementRepository.listTermsAgreements(
        user?.tenantId ?? "",
      );
    expect(agreements).toEqual([
      expect.objectContaining({
        tenantId: user?.tenantId,
        userId: user?.id,
        termsOfServiceVersion: legalVersions.termsOfService,
        privacyPolicyVersion: legalVersions.privacyPolicy,
        agreedAt,
      }),
    ]);
  });

  it.each([
    {
      name: "terms of service",
      overrides: { termsOfServiceVersion: "tos-2025-01" },
    },
    {
      name: "privacy policy",
      overrides: { privacyPolicyVersion: "privacy-2025-01" },
    },
    {
      name: "missing terms of service version",
      overrides: { termsOfServiceVersion: "" },
    },
  ])(
    "refuses an $name that is not the current version and creates no tenant or user",
    async ({ overrides }) => {
      const setup = createSetup();
      const token = await issueToken(setup, NEW_EMAIL);

      const response = await completeSignup(setup.app, token, overrides);

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "TermsVersionChanged",
      });
      expect(
        await setup.deps.userRepository.findUserByEmail(NEW_EMAIL),
      ).toBeNull();
    },
  );

  it("keeps the token usable after a refused version so the signup can be retried", async () => {
    const setup = createSetup();
    const token = await issueToken(setup, NEW_EMAIL);

    await completeSignup(setup.app, token, {
      termsOfServiceVersion: "tos-2025-01",
    });
    const response = await completeSignup(setup.app, token);

    expect(response.status).toBe(201);
  });
});

describe("the Owner who closed the browser before paying", () => {
  it("signs in again with the pending plan and the permission to choose and pay for it", async () => {
    const setup = createSetup();
    await signUp(setup, NEW_EMAIL);

    const cookie = await loginAs(setup.app, NEW_EMAIL, VALID_PASSWORD);
    const session = await call(setup.app, cookie, "GET", "/api/session");

    expect(session.status).toBe(200);
    expect(await session.json()).toMatchObject({
      subscriptionStatus: "pendingPayment",
      permissions: expect.arrayContaining(["manageSubscription"]),
    });
  });
});

describe("terms agreement endpoint after signup", () => {
  it("stores the versions, the user and the time of the agreement next to the one made at signup", async () => {
    const setup = createSetup();
    const cookie = await signUp(setup, NEW_EMAIL);
    const agreedAt = new Date("2026-06-02T03:04:05.000Z");
    setup.clock.set(agreedAt);

    const response = await agreeTo(setup.app, cookie, {
      termsOfServiceVersion: legalVersions.termsOfService,
      privacyPolicyVersion: legalVersions.privacyPolicy,
    });

    expect(response.status).toBe(201);
    const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
    const agreements =
      await setup.deps.termsAgreementRepository.listTermsAgreements(
        user?.tenantId ?? "",
      );
    expect(agreements).toHaveLength(2);
    expect(
      agreements.find((item) => item.agreedAt.getTime() === agreedAt.getTime()),
    ).toMatchObject({
      tenantId: user?.tenantId,
      userId: user?.id,
      termsOfServiceVersion: legalVersions.termsOfService,
      privacyPolicyVersion: legalVersions.privacyPolicy,
    });
  });

  it.each([
    {
      name: "terms of service",
      versions: {
        termsOfServiceVersion: "tos-2025-01",
        privacyPolicyVersion: legalVersions.privacyPolicy,
      },
    },
    {
      name: "privacy policy",
      versions: {
        termsOfServiceVersion: legalVersions.termsOfService,
        privacyPolicyVersion: "privacy-2025-01",
      },
    },
  ])(
    "answers 409 and stores nothing for an old $name version",
    async ({ versions }) => {
      const setup = createSetup();
      const cookie = await signUp(setup, NEW_EMAIL);

      const response = await agreeTo(setup.app, cookie, versions);

      expect(response.status).toBe(409);
      const user = await setup.deps.userRepository.findUserByEmail(NEW_EMAIL);
      expect(
        await setup.deps.termsAgreementRepository.listTermsAgreements(
          user?.tenantId ?? "",
        ),
      ).toHaveLength(1);
    },
  );
});

describe("signup answers 503 when a legal text, version or plan is missing", () => {
  it.each([
    {
      name: "terms of service text",
      documents: {
        privacyPolicy: {
          version: legalVersions.privacyPolicy,
          bodyMarkdown: "p",
        },
        commercialTransactions: {
          version: legalVersions.commercialTransactions,
          bodyMarkdown: "c",
        },
      },
    },
    {
      name: "privacy policy text",
      documents: {
        termsOfService: {
          version: legalVersions.termsOfService,
          bodyMarkdown: "t",
        },
        commercialTransactions: {
          version: legalVersions.commercialTransactions,
          bodyMarkdown: "c",
        },
      },
    },
    {
      name: "commercial transactions text",
      documents: {
        termsOfService: {
          version: legalVersions.termsOfService,
          bodyMarkdown: "t",
        },
        privacyPolicy: {
          version: legalVersions.privacyPolicy,
          bodyMarkdown: "p",
        },
      },
    },
  ])(
    "answers 503 on the plans when the $name is missing",
    async ({ documents }) => {
      const setup = createSetup({
        documents: new InMemoryLegalDocuments(documents),
      });

      const response = await call(setup.app, "", "GET", "/api/public/plans");

      expect(response.status).toBe(503);
    },
  );

  it.each([
    { name: "terms of service", field: "termsOfService" as const },
    { name: "privacy policy", field: "privacyPolicy" as const },
    {
      name: "commercial transactions",
      field: "commercialTransactions" as const,
    },
  ])(
    "answers 503 on the plans when the $name version is missing",
    async ({ field }) => {
      const setup = createSetup({
        versions: { ...legalVersions, [field]: "" },
      });

      const response = await call(setup.app, "", "GET", "/api/public/plans");

      expect(response.status).toBe(503);
    },
  );

  it("answers 503 on the plans when no plan is configured", async () => {
    const setup = createSetup({ plans: [] });

    const response = await call(setup.app, "", "GET", "/api/public/plans");

    expect(response.status).toBe(503);
  });

  it("answers 200 on the plans when every legal text, version and plan is configured", async () => {
    const setup = createSetup();

    const response = await call(setup.app, "", "GET", "/api/public/plans");

    expect(response.status).toBe(200);
  });
});

describe("signup routes with the flag OFF", () => {
  it.each<{ name: string; method: string; path: string; body?: unknown }>([
    { name: "public plans", method: "GET", path: "/api/public/plans" },
    {
      name: "public legal document",
      method: "GET",
      path: "/api/public/legal/termsOfService",
    },
    {
      name: "signup request",
      method: "POST",
      path: "/api/public/signup-requests",
      body: { email: NEW_EMAIL },
    },
    {
      name: "signup",
      method: "POST",
      path: "/api/public/signups",
      body: {
        token: "x",
        tenantName: "x",
        userName: "x",
        password: VALID_PASSWORD,
      },
    },
    {
      name: "terms agreement",
      method: "POST",
      path: "/api/subscription/terms-agreements",
      body: {
        termsOfServiceVersion: legalVersions.termsOfService,
        privacyPolicyVersion: legalVersions.privacyPolicy,
      },
    },
  ])("answers 404 for $name", async ({ method, path, body }) => {
    const setup = createSetup({ enabled: false });

    const response = await call(setup.app, "", method, path, body);

    expect(response.status).toBe(404);
  });

  it("sends no mail and creates no user for a signup request", async () => {
    const setup = createSetup({ enabled: false });

    await requestSignup(setup.app, NEW_EMAIL);

    expect(setup.mail.sent).toHaveLength(0);
    expect(
      await setup.deps.userRepository.findUserByEmail(NEW_EMAIL),
    ).toBeNull();
  });
});
