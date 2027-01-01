import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { SubscriptionPlan } from "../../../domain/entity/SubscriptionPlan.js";
import type { MailMessage } from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import type { AppDependencies } from "../../../domain/usecase/adapter-interface/ports.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemoryClock } from "../../repository/InMemoryClock.js";
import { InMemoryMailSender } from "../../repository/InMemoryMailSender.js";
import { createApp } from "./createApp.js";
import { call } from "./testSupport/apiFixture.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TOTP_STEP = 30_000;
const startedAt = new Date("2026-12-28T09:00:00.000Z");
const ownerEmail = "owner@example.com";
const ownerPassword = "owner-password-123";
const newPassword = "new-password-456";
const unknownEmail = "nobody@example.com";

const plan: SubscriptionPlan = {
  code: "standard",
  name: "標準",
  description: "テスト用の plan",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_test",
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 100,
};

const paidSaasConfig = (enabled: boolean): AppDependencies["paidSaas"] => ({
  enabled,
  plans: [plan],
  appBaseUrl: "https://app.example",
  errorNotificationTo: "ops@example.com",
  productName: "判断ナレッジ",
  tenantDataDeletionEnabled: false,
  legalVersions: {
    termsOfService: "terms-test",
    privacyPolicy: "privacy-test",
    commercialTransactions: "commercial-test",
  },
});

const setUp = async (options: { paidSaas?: boolean } = {}) => {
  const clock = new InMemoryClock(new Date(startedAt));
  const mail = new InMemoryMailSender();
  const dependencies = createInMemoryDependencies({
    clock,
    mail,
    paidSaas: paidSaasConfig(options.paidSaas ?? true),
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
  return { app: createApp(dependencies), dependencies, clock, mail };
};

const later = (clock: InMemoryClock, milliseconds: number) =>
  clock.set(new Date(clock.now().getTime() + milliseconds));

const post = (
  app: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  cookie = "",
) => call(app, cookie, "POST", path, body);

const passwordLogin = (
  app: ReturnType<typeof createApp>,
  email = ownerEmail,
  password = ownerPassword,
) => post(app, "/api/session", { email, password });

const setCookieOf = (response: Response) =>
  response.headers.get("set-cookie") ?? "";

const expectRefused = (response: Response) => {
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(response.status).toBeLessThan(500);
  expect(setCookieOf(response)).not.toContain("session=");
};

const expectAccepted = (response: Response) => {
  expect(response.status).toBe(200);
  expect(setCookieOf(response)).toContain("session=");
};

const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const base32Decode = (value: string): Buffer => {
  const bytes: number[] = [];
  let bits = 0;
  let bitCount = 0;
  for (const char of value.replace(/=+$/u, "").toUpperCase()) {
    const index = base32Alphabet.indexOf(char);
    if (index < 0) throw new Error("Secret is not base32");
    bits = ((bits << 5) | index) & 0xffff;
    bitCount += 5;
    if (bitCount >= 8) {
      bytes.push((bits >>> (bitCount - 8)) & 0xff);
      bitCount -= 8;
    }
  }
  return Buffer.from(bytes);
};

const totpCode = (secret: string, atMilliseconds: number): string => {
  const counter = Math.floor(atMilliseconds / TOTP_STEP);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", base32Decode(secret))
    .update(message)
    .digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
};

const codeAt = (secret: string, clock: InMemoryClock, stepOffset = 0) =>
  totpCode(secret, clock.now().getTime() + stepOffset * TOTP_STEP);

const otherCode = (secret: string, clock: InMemoryClock) =>
  String((Number(codeAt(secret, clock)) + 1) % 1_000_000).padStart(6, "0");

const challengeFor = async (app: ReturnType<typeof createApp>) => {
  const response = await passwordLogin(app);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    totpRequired: boolean;
    challengeToken: string;
  };
  expect(body.totpRequired).toBe(true);
  return body.challengeToken;
};

const verifyCode = (
  app: ReturnType<typeof createApp>,
  challengeToken: string,
  code: string,
) => post(app, "/api/session/totp", { challengeToken, code });

const enrollOwner = async (
  app: ReturnType<typeof createApp>,
  clock: InMemoryClock,
) => {
  const login = await passwordLogin(app);
  const cookie = setCookieOf(login);
  expect(cookie).toContain("session=");
  const started = await call(app, cookie, "POST", "/api/me/totp");
  expect(started.ok).toBe(true);
  const { secret, otpauthUrl } = (await started.json()) as {
    secret: string;
    otpauthUrl: string;
  };
  expect(otpauthUrl.startsWith("otpauth://totp/")).toBe(true);
  expect(otpauthUrl).toContain(`issuer=${encodeURIComponent("判断ナレッジ")}&`);
  const confirmed = await call(app, cookie, "POST", "/api/me/totp/confirm", {
    code: codeAt(secret, clock),
  });
  expect(confirmed.ok).toBe(true);
  const { recoveryCodes } = (await confirmed.json()) as {
    recoveryCodes: string[];
  };
  expect(recoveryCodes).toHaveLength(10);
  return { cookie, secret, recoveryCodes };
};

const lastMailToken = (mail: InMemoryMailSender, index: number) => {
  const message: MailMessage | undefined = mail.sent[index];
  if (message === undefined) throw new Error("Expected a mail was not sent");
  return message.text.match(/token=([^\s&"']+)/u)?.[1] ?? "";
};

const requestPasswordReset = (
  app: ReturnType<typeof createApp>,
  email: string,
) => post(app, "/api/public/password-reset-requests", { email });

const resetPassword = (
  app: ReturnType<typeof createApp>,
  token: string,
  password: string,
) => post(app, "/api/public/password-resets", { token, password });

describe("password reset request", () => {
  it("answers the same 202 for a registered and an unknown address", async () => {
    const { app, mail } = await setUp();
    const known = await requestPasswordReset(app, ownerEmail);
    const unknown = await requestPasswordReset(app, unknownEmail);
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(await known.text()).toBe(await unknown.text());
    expect(mail.sent.map((message) => message.to)).toEqual([ownerEmail]);
  });

  it("accepts the reset token up to 1 hour after the request", async () => {
    const { app, clock, mail } = await setUp();
    await requestPasswordReset(app, ownerEmail);
    later(clock, 59 * MINUTE);
    const response = await resetPassword(
      app,
      lastMailToken(mail, 0),
      newPassword,
    );
    expect(response.status).toBe(204);
  });

  it("refuses the reset token more than 1 hour after the request", async () => {
    const { app, clock, mail } = await setUp();
    await requestPasswordReset(app, ownerEmail);
    later(clock, HOUR + MINUTE);
    const response = await resetPassword(
      app,
      lastMailToken(mail, 0),
      newPassword,
    );
    expectRefused(response);
  });

  it("refuses the reset token a second time", async () => {
    const { app, mail } = await setUp();
    await requestPasswordReset(app, ownerEmail);
    const token = lastMailToken(mail, 0);
    expect((await resetPassword(app, token, newPassword)).status).toBe(204);
    expectRefused(await resetPassword(app, token, "third-password-789"));
  });

  it("refuses an older reset token after a new request", async () => {
    const { app, mail } = await setUp();
    await requestPasswordReset(app, ownerEmail);
    await requestPasswordReset(app, ownerEmail);
    expectRefused(
      await resetPassword(app, lastMailToken(mail, 0), newPassword),
    );
    expect(
      (await resetPassword(app, lastMailToken(mail, 1), newPassword)).status,
    ).toBe(204);
  });

  it("deletes every session of the user after the password is reset", async () => {
    const { app, mail } = await setUp();
    const firstCookie = setCookieOf(await passwordLogin(app));
    const secondCookie = setCookieOf(await passwordLogin(app));
    expect(firstCookie).toContain("session=");
    expect(secondCookie).toContain("session=");
    await requestPasswordReset(app, ownerEmail);
    const reset = await resetPassword(app, lastMailToken(mail, 0), newPassword);
    expect(reset.status).toBe(204);
    expect((await call(app, firstCookie, "GET", "/api/session")).status).toBe(
      401,
    );
    expect((await call(app, secondCookie, "GET", "/api/session")).status).toBe(
      401,
    );
    expect((await passwordLogin(app)).status).toBe(401);
    expectAccepted(await passwordLogin(app, ownerEmail, newPassword));
  });

  it("does not skip the second factor after a password reset", async () => {
    const { app, clock, mail } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    await requestPasswordReset(app, ownerEmail);
    expect(
      (await resetPassword(app, lastMailToken(mail, 0), newPassword)).status,
    ).toBe(204);
    const login = await passwordLogin(app, ownerEmail, newPassword);
    expect(login.status).toBe(200);
    expect(setCookieOf(login)).not.toContain("session=");
    const body = (await login.json()) as {
      totpRequired: boolean;
      challengeToken: string;
    };
    expect(body.totpRequired).toBe(true);
    expectAccepted(
      await verifyCode(app, body.challengeToken, codeAt(secret, clock)),
    );
  });
});

describe("login with a second factor", () => {
  it("returns no session cookie for a confirmed factor until the code is accepted", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const login = await passwordLogin(app);
    expect(login.status).toBe(200);
    expect(setCookieOf(login)).not.toContain("session=");
    const body = (await login.json()) as {
      totpRequired: boolean;
      challengeToken: string;
    };
    expect(body.totpRequired).toBe(true);
    expectAccepted(
      await verifyCode(app, body.challengeToken, codeAt(secret, clock)),
    );
  });

  it("refuses a code that was already used", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const code = codeAt(secret, clock);
    expectAccepted(await verifyCode(app, await challengeFor(app), code));
    expectRefused(await verifyCode(app, await challengeFor(app), code));
  });

  it.each([
    { name: "the previous step", stepOffset: -1, accepted: true },
    { name: "the next step", stepOffset: 1, accepted: true },
    { name: "two steps earlier", stepOffset: -2, accepted: false },
    { name: "two steps later", stepOffset: 2, accepted: false },
  ])("handles a code of $name", async ({ stepOffset, accepted }) => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const response = await verifyCode(
      app,
      await challengeFor(app),
      codeAt(secret, clock, stepOffset),
    );
    if (accepted) expectAccepted(response);
    else expectRefused(response);
  });

  it("locks the factor for 15 minutes after 5 failures", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const wrong = otherCode(secret, clock);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expectRefused(await verifyCode(app, await challengeFor(app), wrong));
    }
    expectRefused(
      await verifyCode(app, await challengeFor(app), codeAt(secret, clock)),
    );
    later(clock, 14 * MINUTE);
    expectRefused(
      await verifyCode(app, await challengeFor(app), codeAt(secret, clock)),
    );
    later(clock, 2 * MINUTE);
    expectAccepted(
      await verifyCode(app, await challengeFor(app), codeAt(secret, clock)),
    );
  });

  it("accepts each recovery code once and refuses a reused one", async () => {
    const { app, clock } = await setUp();
    const { recoveryCodes } = await enrollOwner(app, clock);
    later(clock, HOUR);
    for (const recoveryCode of recoveryCodes) {
      expectAccepted(
        await verifyCode(app, await challengeFor(app), recoveryCode),
      );
    }
    expectRefused(
      await verifyCode(app, await challengeFor(app), recoveryCodes[0] ?? ""),
    );
    expectRefused(
      await verifyCode(app, await challengeFor(app), recoveryCodes[9] ?? ""),
    );
  });

  it("accepts a challenge within 10 minutes", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const challengeToken = await challengeFor(app);
    later(clock, 9 * MINUTE);
    expectAccepted(
      await verifyCode(app, challengeToken, codeAt(secret, clock)),
    );
  });

  it("refuses a challenge after 10 minutes", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const challengeToken = await challengeFor(app);
    later(clock, 10 * MINUTE + 1_000);
    expectRefused(await verifyCode(app, challengeToken, codeAt(secret, clock)));
  });

  it("works a challenge once", async () => {
    const { app, clock } = await setUp();
    const { secret } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const challengeToken = await challengeFor(app);
    expectAccepted(
      await verifyCode(app, challengeToken, codeAt(secret, clock)),
    );
    later(clock, MINUTE);
    expectRefused(await verifyCode(app, challengeToken, codeAt(secret, clock)));
    expectAccepted(
      await verifyCode(app, await challengeFor(app), codeAt(secret, clock)),
    );
  });

  it("forces enrollment when the tenant requires TOTP", async () => {
    const { app, clock, dependencies } = await setUp();
    await dependencies.tenantRepository.updateTenant({
      id: "tenant-a",
      name: "テナントA",
      loginMethods: ["password"],
      allowedEmailDomain: null,
      totpRequired: true,
    });
    const login = await passwordLogin(app);
    expect(login.status).toBe(200);
    expect(setCookieOf(login)).not.toContain("session=");
    const body = (await login.json()) as {
      totpEnrollmentRequired: boolean;
      challengeToken: string;
    };
    expect(body.totpEnrollmentRequired).toBe(true);
    const started = await post(app, "/api/me/totp", {
      challengeToken: body.challengeToken,
    });
    expect(started.ok).toBe(true);
    const { secret } = (await started.json()) as { secret: string };
    const confirmed = await post(app, "/api/me/totp/confirm", {
      challengeToken: body.challengeToken,
      code: codeAt(secret, clock),
    });
    expect(confirmed.ok).toBe(true);
    expect(
      ((await confirmed.json()) as { recoveryCodes: string[] }).recoveryCodes,
    ).toHaveLength(10);
    later(clock, HOUR);
    const next = await passwordLogin(app);
    const nextBody = (await next.json()) as { totpRequired: boolean };
    expect(nextBody.totpRequired).toBe(true);
  });

  it("does not force enrollment when the tenant does not require TOTP", async () => {
    const { app } = await setUp();
    const login = await passwordLogin(app);
    expect(login.status).toBe(200);
    expectAccepted(login);
  });

  it("disables the factor only with the password", async () => {
    const { app, clock } = await setUp();
    const { cookie } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const refused = await call(app, cookie, "DELETE", "/api/me/totp", {
      password: "wrong-password-999",
    });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(refused.status).toBeLessThan(500);
    const stillRequired = (await (await passwordLogin(app)).json()) as {
      totpRequired: boolean;
    };
    expect(stillRequired.totpRequired).toBe(true);
    const removed = await call(app, cookie, "DELETE", "/api/me/totp", {
      password: ownerPassword,
    });
    expect(removed.status).toBe(204);
    expectAccepted(await passwordLogin(app));
  });

  it("keeps secrets and hashes out of every answer", async () => {
    const { app, clock, dependencies, mail } = await setUp();
    const { cookie, secret, recoveryCodes } = await enrollOwner(app, clock);
    later(clock, HOUR);
    const answers: string[] = [];
    const login = await passwordLogin(app);
    answers.push(await login.text());
    const challengeToken = (
      JSON.parse(answers[0] ?? "{}") as {
        challengeToken: string;
      }
    ).challengeToken;
    const verified = await verifyCode(
      app,
      challengeToken,
      codeAt(secret, clock),
    );
    answers.push(await verified.text(), setCookieOf(verified));
    const reset = await requestPasswordReset(app, ownerEmail);
    answers.push(await reset.text());
    answers.push(await (await call(app, cookie, "GET", "/api/me")).text());
    answers.push(await (await call(app, cookie, "GET", "/api/session")).text());
    const owner = await dependencies.userRepository.findUserByEmail(ownerEmail);
    expect(owner).not.toBeNull();
    const factor = owner
      ? await dependencies.userTotpFactorRepository.findUserTotpFactor(owner.id)
      : null;
    expect(factor).not.toBeNull();
    const forbidden = [
      secret,
      owner?.passwordHash ?? "",
      factor?.encryptedSecret ?? "",
      ...(factor?.recoveryCodeHashes ?? []),
      ...recoveryCodes,
      lastMailToken(mail, 0),
    ].filter((value) => value.length > 0);
    expect(forbidden.length).toBeGreaterThan(recoveryCodes.length);
    for (const answer of answers) {
      for (const value of forbidden) {
        expect(answer).not.toContain(value);
      }
      expect(answer).not.toMatch(/[0-9a-f]{64}/u);
      expect(answer).not.toContain("passwordHash");
      expect(answer).not.toContain("recoveryCodeHashes");
      expect(answer).not.toContain("encryptedSecret");
      expect(answer).not.toContain("tokenHash");
    }
  });
});

describe("with PAID_SAAS_ENABLED off", () => {
  it("keeps POST /api/session answering as before, even when the tenant requires TOTP", async () => {
    const { app, dependencies } = await setUp({ paidSaas: false });
    await dependencies.tenantRepository.updateTenant({
      id: "tenant-a",
      name: "テナントA",
      loginMethods: ["password"],
      allowedEmailDomain: null,
      totpRequired: true,
    });
    const success = await passwordLogin(app);
    expectAccepted(success);
    const body = (await success.json()) as Record<string, unknown>;
    expect((body.user as { email: string }).email).toBe(ownerEmail);
    expect(body).not.toHaveProperty("totpRequired");
    expect(body).not.toHaveProperty("totpEnrollmentRequired");
    const failure = await passwordLogin(app, ownerEmail, "wrong-password-999");
    expect(failure.status).toBe(401);
    expect(setCookieOf(failure)).not.toContain("session=");
  });

  it("reports in the session answer whether two-factor sign-in is on", async () => {
    const { app, clock } = await setUp();
    const sessionTotpEnabled = async (cookie: string) =>
      (
        (await (await call(app, cookie, "GET", "/api/session")).json()) as {
          totpEnabled: boolean;
        }
      ).totpEnabled;
    const beforeEnrollment = setCookieOf(await passwordLogin(app));
    expect(await sessionTotpEnabled(beforeEnrollment)).toBe(false);
    const { cookie } = await enrollOwner(app, clock);
    expect(await sessionTotpEnabled(cookie)).toBe(true);
    later(clock, HOUR);
    const removed = await call(app, cookie, "DELETE", "/api/me/totp", {
      password: ownerPassword,
    });
    expect(removed.status).toBe(204);
    expectAccepted(await passwordLogin(app));
    expect(
      await sessionTotpEnabled(setCookieOf(await passwordLogin(app))),
    ).toBe(false);
  });
});
