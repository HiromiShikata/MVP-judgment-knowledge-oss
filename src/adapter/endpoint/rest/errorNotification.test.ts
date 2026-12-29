import { describe, expect, it } from "vitest";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call, loginAs } from "./testSupport/apiFixture.js";

const ownerEmail = "owner@example.com";
const ownerPassword = "owner-password-123";
const notificationTo = "ops@example.com";
const startedAt = new Date("2026-12-28T09:00:00.000Z");

const paidSaasConfig = (enabled: boolean): AppDependencies["paidSaas"] => ({
  enabled,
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
});

const setUp = async (startAt: Date = startedAt) => {
  const clock = new InMemoryClock(new Date(startAt));
  const mail = new InMemoryMailSender();
  const dependencies = createInMemoryDependencies({
    clock,
    mail,
    paidSaas: paidSaasConfig(true),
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
    ownerUser: { email: ownerEmail, name: "オーナー", password: ownerPassword },
    seedJudgmentCases: [],
  });
  const app = createApp(dependencies);
  const cookie = await loginAs(app, ownerEmail, ownerPassword);
  return { app, cookie, dependencies, clock, mail };
};

const failEveryUserLookup = (dependencies: AppDependencies) => {
  const repository = dependencies.userRepository;
  for (const name of Object.getOwnPropertyNames(
    Object.getPrototypeOf(repository),
  )) {
    if (name === "constructor") continue;
    Reflect.set(repository, name, async () => {
      throw new Error("database unreachable");
    });
  }
};

const failingRequest = (app: ReturnType<typeof createApp>, cookie: string) =>
  call(app, cookie, "GET", "/api/me");

describe("error notification mail", () => {
  it("mails an unhandled error to the configured address", async () => {
    const { app, cookie, dependencies, mail } = await setUp();
    failEveryUserLookup(dependencies);
    const response = await failingRequest(app, cookie);
    expect(response.status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]?.to).toBe(notificationTo);
  });

  it("sends no second mail for the same error on the same day but raises the count", async () => {
    const { app, cookie, dependencies, mail } = await setUp();
    failEveryUserLookup(dependencies);
    expect((await failingRequest(app, cookie)).status).toBe(500);
    expect((await failingRequest(app, cookie)).status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    const notifications = Reflect.get(
      dependencies.errorNotificationRepository,
      "notifications",
    ) as Map<string, { count: number }>;
    expect([...notifications.values()].map((item) => item.count)).toEqual([2]);
  });

  it("sends a mail again on the next UTC day", async () => {
    const { app, cookie, dependencies, clock, mail } = await setUp(
      new Date("2026-12-28T23:59:00.000Z"),
    );
    failEveryUserLookup(dependencies);
    expect((await failingRequest(app, cookie)).status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    clock.set(new Date("2026-12-29T00:00:00.000Z"));
    expect((await failingRequest(app, cookie)).status).toBe(500);
    expect(mail.sent).toHaveLength(2);
    expect(mail.sent[1]?.to).toBe(notificationTo);
  });

  it("keeps passwords, tokens and request bodies out of the mail", async () => {
    const { app, cookie, dependencies, mail } = await setUp();
    const sessionToken = cookie.match(/session=([^;]+)/u)?.[1] ?? "";
    expect(sessionToken.length).toBeGreaterThan(0);
    failEveryUserLookup(dependencies);
    const passwordMarker = "leaked-password-marker-7319";
    const response = await call(app, cookie, "POST", "/api/session", {
      email: ownerEmail,
      password: passwordMarker,
    });
    expect(response.status).toBe(500);
    expect(mail.sent).toHaveLength(1);
    const sent = mail.sent[0];
    expect(sent).toBeDefined();
    const mailText = `${sent?.subject ?? ""}\n${sent?.text ?? ""}`;
    expect(mailText).not.toContain(passwordMarker);
    expect(mailText).not.toContain(ownerPassword);
    expect(mailText).not.toContain(sessionToken);
    expect(mailText).not.toContain(JSON.stringify({ email: ownerEmail }));
  });

  it("does not change the response when the mail fails", async () => {
    const { app, cookie, dependencies, clock } = await setUp();
    failEveryUserLookup(dependencies);
    const working = await failingRequest(app, cookie);
    const workingBody = await working.text();
    let attempts = 0;
    dependencies.mail = {
      async send() {
        attempts += 1;
        throw new Error("mail service unavailable");
      },
    };
    clock.set(new Date("2026-12-29T09:00:00.000Z"));
    const failing = await failingRequest(app, cookie);
    expect(attempts).toBe(1);
    expect(failing.status).toBe(working.status);
    expect(await failing.text()).toBe(workingBody);
  });
});
