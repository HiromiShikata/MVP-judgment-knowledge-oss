import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const adminLogin = (app: Parameters<typeof createUserWithPermissions>[0]) =>
  loginAs(app, "admin@example.com", "correct-password-123");

describe("role delegation and request limits", () => {
  it("denies assigning a custom role whose permissions the actor does not hold", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await adminLogin(app);
    const elevated = await call(app, adminCookie, "POST", "/api/roles", {
      name: "権限の高いロール",
      permissions: ["manageOrganizations", "manageUsers"],
    });
    expect(elevated.status).toBe(201);
    const elevatedRole = await elevated.json();
    const narrow = await call(app, adminCookie, "POST", "/api/roles", {
      name: "利用者管理のみ",
      permissions: ["manageUsers"],
    });
    const narrowRole = await narrow.json();
    const target = await call(app, adminCookie, "POST", "/api/users", {
      email: "delegation-target@example.com",
      name: "対象",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "delegation-target-password",
    });
    const targetUser = await target.json();
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "manage-only@example.com",
      permissions: ["manageUsers"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });

    const escalated = await call(
      app,
      userCookie,
      "PUT",
      `/api/users/${targetUser.id}`,
      {
        name: "対象",
        roleIds: [elevatedRole.id],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    );
    expect(escalated.status).toBe(403);

    const delegable = await call(
      app,
      userCookie,
      "PUT",
      `/api/users/${targetUser.id}`,
      {
        name: "対象",
        roleIds: [narrowRole.id],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    );
    expect(delegable.status).toBe(200);
  });

  it("rejects CSV rows that assign an Owner or an undelegable custom role", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await adminLogin(app);
    const elevated = await call(app, adminCookie, "POST", "/api/roles", {
      name: "監査権限",
      permissions: ["manageOrganizations", "manageUsers"],
    });
    expect(elevated.status).toBe(201);
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "csv-manager@example.com",
      permissions: ["manageUsers"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const response = await call(app, userCookie, "POST", "/api/csv-imports", {
      kind: "users",
      content: [
        "email,name,roles,organizations,viewableOrganizations",
        "self-owner@example.com,自分,Owner,,",
        "self-elevated@example.com,昇格,監査権限,,",
      ].join("\n"),
    });
    expect(response.status).toBe(200);
    const rows = (await response.json()).rows;
    expect(rows).toEqual([
      { line: 2, status: "error", message: expect.any(String) },
      { line: 3, status: "error", message: expect.any(String) },
    ]);
  });

  it("returns only the dashboard counts the caller may view", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await adminLogin(app);
    const cookie = await createUserWithPermissions(app, adminCookie, {
      email: "consult-only@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const response = await call(app, cookie, "GET", "/api/dashboard");
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.judgmentCaseCount).toBeNull();
    expect(body.judgmentCriterionCount).toBeNull();
    expect(body.documentsAwaitingReviewCount).toBeNull();
    expect(body.extractedDocumentCount).toBeNull();
    expect(body.organizationCaseCounts).toEqual([]);
    expect(typeof body.unrecordedConsultationCount).toBe("number");
  });

  it("rejects a multipart body larger than the limit before parsing it", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await adminLogin(app);
    const oversized = new Uint8Array(32 * 1024 * 1024 + 1);
    const response = await app.request(
      new Request("https://app.example/api/consultations", {
        method: "POST",
        headers: {
          cookie: adminCookie,
          "content-type": "multipart/form-data; boundary=limit-test",
        },
        body: oversized,
      }),
    );
    expect(response.status).toBe(413);
  });
});
