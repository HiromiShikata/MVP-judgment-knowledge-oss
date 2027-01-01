import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { D1DatabaseLike } from "../../repository/D1JudgmentCaseRepository.js";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const adminEmail = "admin@example.com";
const adminPassword = "correct-password-123";

const sessionToken = (cookie: string) =>
  cookie.match(/session=([^;]+)/)?.[1] ?? "";
const sha256Hex = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const databaseOf = (
  dependencies: Awaited<ReturnType<typeof createApiFixture>>["dependencies"],
) => Reflect.get(dependencies.sessionRepository, "database") as D1DatabaseLike;

describe("session REST API", () => {
  it("logs in with valid credentials and rejects an invalid password", async () => {
    const { app } = await createApiFixture();
    const success = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      }),
    );
    expect(success.status).toBe(200);
    expect((await success.json()).user.email).toBe(adminEmail);
    expect(success.headers.get("set-cookie")).toContain("session=");
    const failure = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: "wrong-password" }),
      }),
    );
    expect(failure.status).toBe(401);
    expect(await failure.json()).toEqual({ error: "Unauthorized" });
  });

  it("stores the password session digest and rejects the digest as a cookie", async () => {
    const { app, dependencies } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const token = sessionToken(cookie);
    const row = await databaseOf(dependencies)
      .prepare("SELECT token_hash FROM session")
      .first<{ token_hash: string }>();

    expect(row?.token_hash).toBe(sha256Hex(token));
    expect(row?.token_hash).not.toBe(token);
    expect(
      (await call(app, `session=${sha256Hex(token)}`, "GET", "/api/session"))
        .status,
    ).toBe(401);
    expect((await call(app, cookie, "GET", "/api/session")).status).toBe(200);
  });

  it("rejects an expired session on every protected route", async () => {
    const { app, dependencies } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const database = databaseOf(dependencies);
    await database
      .prepare("UPDATE session SET expires_at=?")
      .bind("1970-01-01T00:00:00.000Z")
      .run();
    const protectedRoutes = [
      ["GET", "/api/session"],
      ["DELETE", "/api/session"],
      ["PUT", "/api/session/tenant"],
      ["GET", "/api/me"],
      ["PUT", "/api/me"],
      ["GET", "/api/permissions"],
      ["GET", "/api/tenant-settings"],
      ["PUT", "/api/tenant-settings"],
      ["GET", "/api/users"],
      ["POST", "/api/users"],
      ["PUT", "/api/users/user-id"],
      ["GET", "/api/roles"],
      ["GET", "/api/roles/role-id"],
      ["POST", "/api/roles"],
      ["PUT", "/api/roles/role-id"],
      ["DELETE", "/api/roles/role-id"],
      ["GET", "/api/organizations"],
      ["POST", "/api/organizations"],
      ["PUT", "/api/organizations/organization-id"],
      ["POST", "/api/csv-imports"],
      ["GET", "/api/tenants"],
      ["POST", "/api/tenants"],
      ["GET", "/api/judgment-cases"],
      ["GET", "/api/judgment-cases/case-id"],
      ["GET", "/api/judgment-criteria"],
      ["POST", "/api/consultations"],
      ["GET", "/api/consultations"],
      ["GET", "/api/consultations/consultation-id"],
      ["PUT", "/api/consultations/consultation-id/judgment"],
      ["GET", "/api/documents"],
      ["POST", "/api/documents"],
      ["GET", "/api/documents/document-id/file"],
      ["POST", "/api/documents/document-id/extractions"],
      ["PUT", "/api/documents/document-id/status"],
      ["GET", "/api/dashboard"],
    ] as const;

    for (const [method, path] of protectedRoutes) {
      expect(
        (await call(app, cookie, method, path)).status,
        `${method} ${path}`,
      ).toBe(401);
    }
  });

  it("enforces the tenant password login method while exempting SuperAdmin", async () => {
    const { app } = await createApiFixture({
      googleLogin: {
        buildAuthorizationUrl: () => "https://accounts.example/authorize",
        exchangeAuthorizationCode: async () => ({
          email: adminEmail,
          emailVerified: true,
          name: "管理者",
        }),
      },
    });
    const adminCookie = await loginAs(app, adminEmail, adminPassword);
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "password-user@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["開発一課"],
      organizationNames: [],
    });
    const settings = await call(
      app,
      adminCookie,
      "PUT",
      "/api/tenant-settings",
      {
        loginMethods: ["google"],
        allowedEmailDomain: null,
      },
    );
    expect(settings.status).toBe(200);
    const denied = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "password-user@example.com",
          password: "viewer-password-123",
        }),
      }),
    );
    expect(denied.status).toBe(401);
    const superAdmin = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      }),
    );
    expect(superAdmin.status).toBe(200);
    expect(userCookie).toContain("session=");
  });

  it("enforces the tenant email domain while exempting SuperAdmin", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(app, adminEmail, adminPassword);
    await createUserWithPermissions(app, adminCookie, {
      email: "outside@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["開発一課"],
      organizationNames: [],
    });
    expect(
      (
        await call(app, adminCookie, "PUT", "/api/tenant-settings", {
          loginMethods: ["password", "google"],
          allowedEmailDomain: "inside.example",
        })
      ).status,
    ).toBe(200);
    const denied = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "outside@example.com",
          password: "viewer-password-123",
        }),
      }),
    );
    expect(denied.status).toBe(401);
    const superAdmin = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      }),
    );
    expect(superAdmin.status).toBe(200);
  });

  it("activates an invited user on first successful login", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(app, adminEmail, adminPassword);
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "invited@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["開発一課"],
      organizationNames: [],
    });
    expect(userCookie).toContain("session=");
    const users = await call(
      app,
      adminCookie,
      "GET",
      "/api/users?q=invited@example.com",
    );
    expect((await users.json()).items).toEqual([
      expect.objectContaining({
        email: "invited@example.com",
        status: "active",
      }),
    ]);
  });

  it("gets and deletes the current session", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const current = await call(app, cookie, "GET", "/api/session");
    expect(current.status).toBe(200);
    expect(await current.json()).toEqual({
      user: expect.objectContaining({ email: adminEmail, name: "管理者" }),
      tenant: { id: "tenant-a", name: "テナントA" },
      isSuperAdmin: true,
      totpEnabled: false,
      permissions: ["manageTenants"],
      tenants: [{ id: "tenant-a", name: "テナントA" }],
      features: { documentExtraction: true },
    });
    expect((await call(app, cookie, "DELETE", "/api/session")).status).toBe(
      204,
    );
    expect((await call(app, cookie, "GET", "/api/session")).status).toBe(401);
  });

  it.each([
    ["session-member@example.com", ["開発一課", "品質保証課"]],
    ["session-no-membership@example.com", []],
  ])("returns membership organizationIds for %s", async (email, names) => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(app, adminEmail, adminPassword);
    const organizationsResponse = await call(
      app,
      adminCookie,
      "GET",
      "/api/organizations",
    );
    const allOrganizations = (await organizationsResponse.json()).items as {
      id: string;
      name: string;
    }[];
    const cookie = await createUserWithPermissions(app, adminCookie, {
      email,
      permissions: [],
      viewableOrganizationNames: names,
      organizationNames: names,
    });
    const expectedIds = allOrganizations
      .filter((organization) => names.includes(organization.name))
      .map((organization) => organization.id)
      .sort();
    const response = await call(app, cookie, "GET", "/api/session");
    expect(response.status).toBe(200);
    expect((await response.json()).user.organizationIds).toEqual(expectedIds);
  });

  it("sets the required cookie flags for HTTPS and omits Secure for HTTP", async () => {
    const { app } = await createApiFixture();
    const httpsResponse = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      }),
    );
    const httpsCookie = httpsResponse.headers.get("set-cookie") ?? "";
    expect(httpsCookie).toContain("HttpOnly");
    expect(httpsCookie).toContain("SameSite=Lax");
    expect(httpsCookie).toContain("Path=/");
    expect(httpsCookie).toContain("Secure");
    const httpResponse = await app.request(
      new Request("http://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: adminEmail, password: adminPassword }),
      }),
    );
    expect(httpResponse.status).toBe(200);
    expect(httpResponse.headers.get("set-cookie") ?? "").not.toContain(
      "Secure",
    );
  });

  it("rejects unsafe cross-origin requests", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const response = await app.request(
      new Request("https://app.example/api/me", {
        method: "PUT",
        headers: {
          cookie,
          origin: "https://evil.example",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "不正な変更" }),
      }),
    );
    expect(response.status).toBe(403);
  });

  it("updates the current user's display name", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const response = await call(app, cookie, "PUT", "/api/me", {
      name: "更新管理者",
    });
    expect(response.status).toBe(200);
    expect((await response.json()).user.name).toBe("更新管理者");
  });

  it("changes the active tenant for SuperAdmin and returns its exact identity", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const created = await call(app, cookie, "POST", "/api/tenants", {
      name: "テナントB",
      ownerEmail: "owner-b@example.com",
      ownerName: "Bオーナー",
      ownerPassword: "owner-b-password-123",
    });
    expect(created.status).toBe(201);
    const tenantId = (await created.json()).id;
    const response = await call(app, cookie, "PUT", "/api/session/tenant", {
      tenantId,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      tenant: { id: tenantId, name: "テナントB" },
      isSuperAdmin: true,
    });
  });

  it("starts and completes Google login for an issued verified user", async () => {
    const googleLogin = {
      buildAuthorizationUrl: ({
        state,
        redirectUri,
      }: {
        state: string;
        redirectUri: string;
      }) =>
        `https://accounts.example/authorize?state=${state}&redirect_uri=${encodeURIComponent(redirectUri)}`,
      exchangeAuthorizationCode: async () => ({
        email: adminEmail,
        emailVerified: true,
        name: "管理者",
      }),
    };
    const { app, dependencies } = await createApiFixture({ googleLogin });
    const start = await app.request(
      "https://app.example/api/auth/google/start",
    );
    expect(start.status).toBe(302);
    expect(start.headers.get("location")).toContain(
      "https://accounts.example/authorize",
    );
    const stateCookie = start.headers.get("set-cookie") ?? "";
    const state = stateCookie.match(/google_state=([^;]+)/)?.[1] ?? "";
    const callback = await app.request(
      new Request(
        `https://app.example/api/auth/google/callback?code=ok&state=${state}`,
        {
          headers: { cookie: stateCookie },
        },
      ),
    );
    expect(callback.status).toBe(302);
    expect(callback.headers.get("location")).toBe("/");
    const cookie = callback.headers.get("set-cookie") ?? "";
    const token = sessionToken(cookie);
    const row = await databaseOf(dependencies)
      .prepare("SELECT token_hash FROM session")
      .first<{ token_hash: string }>();
    expect(cookie).toContain("session=");
    expect(row?.token_hash).toBe(sha256Hex(token));
  });

  it("rejects unknown, unverified, and state-mismatched Google logins", async () => {
    const scenarios = [
      {
        result: {
          email: "unknown@example.com",
          emailVerified: true,
          name: "不明",
        },
      },
      { result: { email: adminEmail, emailVerified: false, name: "管理者" } },
    ];
    for (const scenario of scenarios) {
      const { app } = await createApiFixture({
        googleLogin: {
          buildAuthorizationUrl: () => "https://accounts.example/authorize",
          exchangeAuthorizationCode: async () => scenario.result,
        },
      });
      const start = await app.request(
        "https://app.example/api/auth/google/start",
      );
      const stateCookie = start.headers.get("set-cookie") ?? "";
      const state = stateCookie.match(/google_state=([^;]+)/)?.[1] ?? "";
      const response = await app.request(
        new Request(
          `https://app.example/api/auth/google/callback?code=ok&state=${state}`,
          { headers: { cookie: stateCookie } },
        ),
      );
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("/login?error=google");
    }
    const { app } = await createApiFixture({
      googleLogin: {
        buildAuthorizationUrl: () => "https://accounts.example/authorize",
        exchangeAuthorizationCode: async () => ({
          email: adminEmail,
          emailVerified: true,
          name: "管理者",
        }),
      },
    });
    const start = await app.request(
      "https://app.example/api/auth/google/start",
    );
    const response = await app.request(
      new Request(
        "https://app.example/api/auth/google/callback?code=ok&state=wrong",
        {
          headers: { cookie: start.headers.get("set-cookie") ?? "" },
        },
      ),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/login?error=google");
  });

  it("returns 503 for Google endpoints when Google login is unavailable", async () => {
    const { app } = await createApiFixture({ googleLogin: null });
    expect(
      (await app.request("https://app.example/api/auth/google/start")).status,
    ).toBe(503);
    expect(
      (
        await app.request(
          "https://app.example/api/auth/google/callback?code=ok&state=state",
        )
      ).status,
    ).toBe(503);
  });
});
