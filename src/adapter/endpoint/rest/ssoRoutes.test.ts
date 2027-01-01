import { createHash } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "../../../domain/entity/User.js";
import type {
  Clock,
  PaidSaasConfig,
} from "../../../domain/usecase/adapter-interface/paidSaasPorts.js";
import { bootstrapTenant } from "../../../domain/usecase/bootstrapTenant.js";
import { OidcAdapter } from "../../external/OidcAdapter.js";
import { createInMemoryDependencies } from "../../repository/createInMemoryDependencies.js";
import { InMemorySecretCipher } from "../../repository/InMemorySecretCipher.js";
import { createApp } from "./createApp.js";
import {
  call,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const ISSUER = "https://idp.example.test";
const CLIENT_ID = "client-a";
const CLIENT_SECRET = "plain-oidc-client-secret-value";
const APP_BASE_URL = "https://app.example";
const CALLBACK_URL = `${APP_BASE_URL}/api/auth/oidc/callback`;
const OWNER_PASSWORD = "owner-password-123";
const MEMBER_EMAIL = "member@tenant-a.example.test";
const OTHER_TENANT_EMAIL = "outsider@tenant-b.example.test";
const STRANGER_EMAIL = "stranger@tenant-a.example.test";
const ATTEMPT_LIFETIME_MS = 10 * 60 * 1000;

const paidSaas: PaidSaasConfig = {
  enabled: true,
  plans: [],
  appBaseUrl: APP_BASE_URL,
  errorNotificationTo: null,
  contactEmail: "contact@example.test",
  productName: "判断ナレッジ",
  tenantDataDeletionEnabled: false,
  legalVersions: {
    termsOfService: "2026-01",
    privacyPolicy: "2026-01",
    commercialTransactions: "2026-01",
  },
};

class TestClock implements Clock {
  private current: Date;

  constructor(initial: Date) {
    this.current = new Date(initial.getTime());
  }

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = new Date(date.getTime());
  }
}

type Consent = {
  clientId: string;
  redirectUri: string;
  nonce: string;
  codeChallenge: string;
  email: string;
  emailVerified: boolean;
};

type TokenOverrides = {
  issuer?: string;
  audience?: string;
  nonce?: string;
  expiresAt?: Date;
  signingKey?: Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
};

const sha256Base64Url = (value: string): string =>
  createHash("sha256").update(value).digest("base64url");

const fakeProviderKeyPairs = Promise.all([
  generateKeyPair("RS256"),
  generateKeyPair("RS256"),
]);

const createFakeProvider = async () => {
  const [{ publicKey, privateKey }, { privateKey: unpublishedKey }] =
    await fakeProviderKeyPairs;
  const publicJwk = {
    ...(await exportJWK(publicKey)),
    kid: "test-key",
    alg: "RS256",
    use: "sig",
  };
  const consents = new Map<string, Consent>();
  let lastCode = "";
  let overrides: TokenOverrides = {};

  const signIdToken = async (consent: Consent, now: Date): Promise<string> => {
    const expiresAt = overrides.expiresAt ?? new Date(now.getTime() + 300_000);
    return new SignJWT({
      email: consent.email,
      email_verified: consent.emailVerified,
      nonce: overrides.nonce ?? consent.nonce,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer(overrides.issuer ?? ISSUER)
      .setAudience(overrides.audience ?? consent.clientId)
      .setSubject("provider-subject-1")
      .setIssuedAt(Math.floor(now.getTime() / 1000))
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(overrides.signingKey ?? privateKey);
  };

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname === "/.well-known/openid-configuration") {
      return Response.json({
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/authorize`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`,
      });
    }
    if (url.pathname === "/jwks") {
      return Response.json({ keys: [publicJwk] });
    }
    if (url.pathname === "/token") {
      const form = new URLSearchParams(await request.text());
      const consent = consents.get(form.get("code") ?? "");
      if (!consent)
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      consents.delete(form.get("code") ?? "");
      if (
        form.get("client_id") !== consent.clientId ||
        form.get("client_secret") !== CLIENT_SECRET ||
        form.get("redirect_uri") !== consent.redirectUri
      ) {
        return Response.json({ error: "invalid_client" }, { status: 401 });
      }
      if (
        sha256Base64Url(form.get("code_verifier") ?? "") !==
        consent.codeChallenge
      ) {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      return Response.json({
        access_token: "provider-access-token",
        token_type: "Bearer",
        id_token: await signIdToken(consent, new Date()),
      });
    }
    return new Response("not found", { status: 404 });
  };

  return {
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      handle(new Request(input, init)),
    issueCode(consent: Consent): string {
      lastCode = `provider-code-${consents.size + 1}-${sha256Base64Url(consent.nonce)}`;
      consents.set(lastCode, consent);
      return lastCode;
    },
    configure(next: TokenOverrides): void {
      overrides = next;
    },
    unpublishedKey,
  };
};

type Provider = Awaited<ReturnType<typeof createFakeProvider>>;

const secretCipher = new InMemorySecretCipher();

const createFixture = async (clock: Clock) => {
  const member: User = {
    id: "user-member-a",
    email: MEMBER_EMAIL,
    name: "メンバー",
    passwordHash: "hash-of-member-password",
    status: "active",
    tenantId: "tenant-a",
    roleIds: [],
    organizationIds: [],
    viewableOrganizationIds: [],
  };
  const outsider: User = {
    ...member,
    id: "user-outsider-b",
    email: OTHER_TENANT_EMAIL,
    tenantId: "tenant-b",
  };
  const dependencies = createInMemoryDependencies({
    secretCipher,
    clock,
    paidSaas,
    oidc: new OidcAdapter(),
    users: [member, outsider],
  });
  for (const tenantId of ["tenant-a", "tenant-b"]) {
    await bootstrapTenant(dependencies, {
      tenantId,
      tenantName: `テナント-${tenantId}`,
      loginMethods: ["password", "google"],
      superAdmin: {
        email: "super@example.test",
        name: "管理者",
        password: "super-password-123",
      },
      ownerUser: {
        email: `owner-${tenantId}@${tenantId}.example.test`,
        name: `Owner-${tenantId}`,
        password: OWNER_PASSWORD,
      },
      seedJudgmentCases: [],
    });
  }
  const tenantA =
    await dependencies.tenantRepository.findTenantById("tenant-a");
  if (tenantA) {
    await dependencies.tenantRepository.updateTenant({
      ...tenantA,
      allowedEmailDomain: "tenant-a.example.test",
    });
  }
  await dependencies.tenantOidcConnectionRepository.saveTenantOidcConnection({
    tenantId: "tenant-a",
    issuer: ISSUER,
    clientId: CLIENT_ID,
    encryptedClientSecret: await secretCipher.encrypt(CLIENT_SECRET),
    enabled: true,
  });
  return { dependencies, app: createApp(dependencies) };
};

const startLogin = (app: ReturnType<typeof createApp>, email: string) =>
  app.request(
    new Request(
      `${APP_BASE_URL}/api/auth/oidc/start?email=${encodeURIComponent(email)}`,
    ),
  );

const callback = (
  app: ReturnType<typeof createApp>,
  code: string,
  state: string,
  oidcStateCookie: string | null,
) =>
  app.request(
    new Request(
      `${CALLBACK_URL}?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`,
      oidcStateCookie === null ? {} : { headers: { cookie: oidcStateCookie } },
    ),
  );

const oidcStateCookieFrom = (start: Response): string => {
  const match = /(?:^|[,;\s])(oidc_state=[^;\s]+)/.exec(
    start.headers.get("set-cookie") ?? "",
  );
  return match?.[1] ?? "";
};

const beginAndConsent = async (
  app: ReturnType<typeof createApp>,
  provider: Provider,
  email: string,
  emailVerified = true,
) => {
  const start = await startLogin(app, email);
  const authorizationUrl = new URL(start.headers.get("location") ?? "");
  const state = authorizationUrl.searchParams.get("state") ?? "";
  const code = provider.issueCode({
    clientId: authorizationUrl.searchParams.get("client_id") ?? "",
    redirectUri: authorizationUrl.searchParams.get("redirect_uri") ?? "",
    nonce: authorizationUrl.searchParams.get("nonce") ?? "",
    codeChallenge: authorizationUrl.searchParams.get("code_challenge") ?? "",
    email,
    emailVerified,
  });
  return {
    start,
    authorizationUrl,
    state,
    code,
    cookie: oidcStateCookieFrom(start),
  };
};

const hasSessionCookie = (response: Response): boolean =>
  /(^|[,;\s])session=[^;\s]+/.test(response.headers.get("set-cookie") ?? "");

const challengeIssued = (response: Response): boolean =>
  /(^|[,;\s])loginChallenge=[^;\s]+/.test(
    response.headers.get("set-cookie") ?? "",
  );

describe("OpenID Connect sign-in", () => {
  let provider: Provider;
  let sharedFixture: ReturnType<typeof createFixture> | undefined;
  // Bootstrapping two tenants is the expensive part of a fixture. The tests
  // that use this helper only need a registered member, a tenant and a fresh
  // login attempt each, and they all share the same fixed clock, so they reuse
  // one fixture per file instead of bootstrapping it again for every test.
  const sharedFixtureOnce = () =>
    (sharedFixture ??= createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    ));

  beforeEach(async () => {
    provider = await createFakeProvider();
    vi.stubGlobal("fetch", provider.fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("signs in a registered user whose e-mail is verified by the provider", async () => {
    const { app } = await sharedFixtureOnce();
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    const response = await callback(app, code, state, cookie);
    expect(hasSessionCookie(response)).toBe(true);
  });

  it("refuses an unregistered user without a session", async () => {
    const { app } = await sharedFixtureOnce();
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      STRANGER_EMAIL,
    );
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it("refuses a user of another tenant without a session", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      OTHER_TENANT_EMAIL,
    );
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it("refuses an e-mail the provider has not verified without a session", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
      false,
    );
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it("refuses a callback whose state was never issued", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const { code, cookie } = await beginAndConsent(app, provider, MEMBER_EMAIL);
    expect(
      hasSessionCookie(await callback(app, code, "forged-state-value", cookie)),
    ).toBe(false);
  });

  it("refuses a callback without the oidc_state cookie", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const { state, code } = await beginAndConsent(app, provider, MEMBER_EMAIL);
    expect(hasSessionCookie(await callback(app, code, state, null))).toBe(
      false,
    );
  });

  it("refuses a second callback that reuses a state", async () => {
    const { app } = await sharedFixtureOnce();
    const first = await beginAndConsent(app, provider, MEMBER_EMAIL);
    expect(
      hasSessionCookie(
        await callback(app, first.code, first.state, first.cookie),
      ),
    ).toBe(true);
    const second = await beginAndConsent(app, provider, MEMBER_EMAIL);
    expect(
      hasSessionCookie(
        await callback(app, second.code, first.state, first.cookie),
      ),
    ).toBe(false);
  });

  it("refuses a callback after the login attempt has expired", async () => {
    const clock = new TestClock(new Date("2026-03-01T00:00:00.000Z"));
    const { app } = await createFixture(clock);
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    clock.set(new Date(clock.now().getTime() + ATTEMPT_LIFETIME_MS + 1000));
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it.each<{ name: string; overrides: TokenOverrides }>([
    { name: "a wrong nonce", overrides: { nonce: "nonce-from-elsewhere" } },
    { name: "a wrong audience", overrides: { audience: "another-client" } },
    {
      name: "a wrong issuer",
      overrides: { issuer: "https://evil.example.test" },
    },
    {
      name: "an expired token",
      overrides: { expiresAt: new Date(Date.now() - 60_000) },
    },
  ])("refuses an ID token with $name", async ({ overrides }) => {
    const { app } = await createFixture(new TestClock(new Date()));
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    provider.configure(overrides);
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it("refuses an ID token with a bad signature", async () => {
    const { app } = await createFixture(new TestClock(new Date()));
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    provider.configure({ signingKey: provider.unpublishedKey });
    expect(hasSessionCookie(await callback(app, code, state, cookie))).toBe(
      false,
    );
  });

  it("puts state, nonce and an S256 code challenge in the authorization URL", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const { start, authorizationUrl, state } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    expect(start.status).toBeGreaterThanOrEqual(300);
    expect(start.status).toBeLessThan(400);
    expect(`${authorizationUrl.origin}${authorizationUrl.pathname}`).toBe(
      `${ISSUER}/authorize`,
    );
    expect(state.length).toBeGreaterThan(0);
    expect(
      authorizationUrl.searchParams.get("nonce")?.length ?? 0,
    ).toBeGreaterThan(0);
    expect(authorizationUrl.searchParams.get("code_challenge")).toMatch(
      /^[A-Za-z0-9_-]{43}$/,
    );
    expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe(
      "S256",
    );
  });

  it("never returns the client secret in an answer", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const owner = await loginAs(
      app,
      "owner-tenant-a@tenant-a.example.test",
      OWNER_PASSWORD,
    );
    const settings = await call(
      app,
      owner,
      "GET",
      "/api/tenant-oidc-connection",
    );
    expect(await settings.text()).not.toContain(CLIENT_SECRET);
    const start = await startLogin(app, MEMBER_EMAIL);
    expect(await start.text()).not.toContain(CLIENT_SECRET);
    const encrypted = await secretCipher.encrypt(CLIENT_SECRET);
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    const response = await callback(app, code, state, cookie);
    const body = await response.text();
    expect(body).not.toContain(CLIENT_SECRET);
    expect(body).not.toContain(encrypted);
  });

  it("answers a disabled connection exactly like a domain without SSO", async () => {
    const { app, dependencies } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const connection =
      await dependencies.tenantOidcConnectionRepository.findTenantOidcConnection(
        "tenant-a",
      );
    if (connection) {
      await dependencies.tenantOidcConnectionRepository.saveTenantOidcConnection(
        {
          ...connection,
          enabled: false,
        },
      );
    }
    const disabled = await startLogin(app, MEMBER_EMAIL);
    const withoutSso = await startLogin(app, "member@no-sso.example.test");
    expect(disabled.status).toBe(withoutSso.status);
    expect(disabled.headers.get("location")).toBe(
      withoutSso.headers.get("location"),
    );
    expect(disabled.headers.get("set-cookie")).toBe(
      withoutSso.headers.get("set-cookie"),
    );
    expect(disabled.headers.get("location") ?? "").not.toContain(ISSUER);
  });

  it("answers the same way at start for a registered and an unknown e-mail", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const registered = await startLogin(app, MEMBER_EMAIL);
    const unknown = await startLogin(app, STRANGER_EMAIL);
    expect(unknown.status).toBe(registered.status);
    const registeredUrl = new URL(registered.headers.get("location") ?? "");
    const unknownUrl = new URL(unknown.headers.get("location") ?? "");
    expect(`${unknownUrl.origin}${unknownUrl.pathname}`).toBe(
      `${registeredUrl.origin}${registeredUrl.pathname}`,
    );
  });

  it("asks for the TOTP challenge instead of a session when the user has a TOTP factor", async () => {
    const { app, dependencies } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    await dependencies.userTotpFactorRepository.saveUserTotpFactor({
      userId: "user-member-a",
      encryptedSecret: await secretCipher.encrypt("JBSWY3DPEHPK3PXP"),
      confirmedAt: new Date("2026-02-01T00:00:00.000Z"),
      lastUsedTimeStep: null,
      failedAttemptCount: 0,
      lockedUntil: null,
      recoveryCodeHashes: [],
    });
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    const response = await callback(app, code, state, cookie);
    expect(hasSessionCookie(response)).toBe(false);
    expect(challengeIssued(response)).toBe(true);
  });

  it("asks for the TOTP challenge instead of a session when the tenant requires TOTP", async () => {
    const { app, dependencies } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const tenant =
      await dependencies.tenantRepository.findTenantById("tenant-a");
    if (tenant) {
      await dependencies.tenantRepository.updateTenant({
        ...tenant,
        totpRequired: true,
      });
    }
    const { state, code, cookie } = await beginAndConsent(
      app,
      provider,
      MEMBER_EMAIL,
    );
    const response = await callback(app, code, state, cookie);
    expect(hasSessionCookie(response)).toBe(false);
    expect(challengeIssued(response)).toBe(true);
  });

  it("answers 403 to a user without manageTenantSettings", async () => {
    const { app } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const ownerCookie = await loginAs(
      app,
      "owner-tenant-a@tenant-a.example.test",
      OWNER_PASSWORD,
    );
    const viewerCookie = await createUserWithPermissions(app, ownerCookie, {
      email: "viewer-tenant-a@tenant-a.example.test",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    expect(
      (await call(app, viewerCookie, "GET", "/api/tenant-oidc-connection"))
        .status,
    ).toBe(403);
    expect(
      (
        await call(app, viewerCookie, "PUT", "/api/tenant-oidc-connection", {
          issuer: "https://other.example.test",
          clientId: "other-client",
          clientSecret: "other-secret",
          enabled: true,
        })
      ).status,
    ).toBe(403);
  });

  it("records the save and the deletion of the connection in the audit log", async () => {
    const { app, dependencies } = await createFixture(
      new TestClock(new Date("2026-03-01T00:00:00.000Z")),
    );
    const ownerCookie = await loginAs(
      app,
      "owner-tenant-a@tenant-a.example.test",
      OWNER_PASSWORD,
    );
    const saved = await call(
      app,
      ownerCookie,
      "PUT",
      "/api/tenant-oidc-connection",
      {
        issuer: ISSUER,
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
        enabled: true,
      },
    );
    expect(saved.status).toBe(200);
    const deleted = await call(
      app,
      ownerCookie,
      "DELETE",
      "/api/tenant-oidc-connection",
    );
    expect(deleted.status).toBe(204);
    const entries =
      await dependencies.auditLogEntryRepository.listAuditLogEntries({
        tenantId: "tenant-a",
        before: null,
        limit: 100,
      });
    expect(
      entries
        .filter((entry) => entry.action.startsWith("oidcConnection"))
        .map((entry) => [entry.action, entry.actorEmail]),
    ).toEqual([
      ["oidcConnectionDeleted", "owner-tenant-a@tenant-a.example.test"],
      ["oidcConnectionSaved", "owner-tenant-a@tenant-a.example.test"],
    ]);
  });
});
