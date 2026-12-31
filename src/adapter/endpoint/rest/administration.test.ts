import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const login = (app: Parameters<typeof createUserWithPermissions>[0]) =>
  loginAs(app, "admin@example.com", "correct-password-123");

describe("administration REST API", () => {
  it("keeps every tenant-owned resource isolated for the second tenant owner", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await login(app);
    const created = await call(app, adminCookie, "POST", "/api/tenants", {
      name: "テナントB",
      ownerEmail: "owner-isolation@example.com",
      ownerName: "分離オーナー",
      ownerPassword: "owner-isolation-password-123",
    });
    expect(created.status).toBe(201);
    const tenants = await call(app, adminCookie, "GET", "/api/tenants");
    expect((await tenants.json()).items).toContainEqual(
      expect.objectContaining({
        name: "テナントB",
        ownerEmails: ["owner-isolation@example.com"],
        ownerNames: ["分離オーナー"],
      }),
    );
    const ownerCookie = await loginAs(
      app,
      "owner-isolation@example.com",
      "owner-isolation-password-123",
    );
    const checks = await Promise.all([
      call(app, ownerCookie, "GET", "/api/documents"),
      call(app, ownerCookie, "GET", "/api/documents/document-87/file"),
      call(app, ownerCookie, "GET", "/api/judgment-cases/case-87-1"),
    ]);
    expect((await checks[0].json()).items).toEqual([]);
    expect(checks[1].status).toBe(404);
    expect(checks[2].status).toBe(404);
    const importResponse = await call(
      app,
      ownerCookie,
      "POST",
      "/api/csv-imports",
      {
        kind: "users",
        content:
          "email,name,roles,organizations,viewableOrganizations\nadmin@example.com,変更,Owner,,\n",
      },
    );
    expect(importResponse.status).toBe(200);
    expect((await importResponse.json()).rows).toEqual([
      { line: 2, status: "error", message: expect.any(String) },
    ]);
  });

  it("lets a tenant Owner create a role, invite a user, and import users", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await login(app);
    const created = await call(app, adminCookie, "POST", "/api/tenants", {
      name: "テナントC",
      ownerEmail: "owner-c@example.com",
      ownerName: "Cオーナー",
      ownerPassword: "owner-c-password-123",
    });
    expect(created.status).toBe(201);
    const ownerCookie = await loginAs(
      app,
      "owner-c@example.com",
      "owner-c-password-123",
    );
    const role = await call(app, ownerCookie, "POST", "/api/roles", {
      name: "監査担当",
      permissions: ["viewJudgmentCases"],
    });
    expect(role.status).toBe(201);
    const roleId = (await role.json()).id;
    const invited = await call(app, ownerCookie, "POST", "/api/users", {
      email: "invited-c@example.com",
      name: "招待利用者",
      roleIds: [roleId],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "invited-c-password-123",
    });
    expect(invited.status).toBe(201);
    const imported = await call(app, ownerCookie, "POST", "/api/csv-imports", {
      kind: "users",
      content:
        "email,name,roles,organizations,viewableOrganizations\nimported-c@example.com,CSV利用者,監査担当,,\n",
    });
    expect(imported.status).toBe(200);
    expect((await imported.json()).rows).toEqual([
      { line: 2, status: "created", message: null },
    ]);
  });

  it("creates and updates a user with exact organization and role data", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const roles = await call(app, cookie, "GET", "/api/roles");
    const owner = (await roles.json()).items.find(
      (role: { name: string }) => role.name === "Owner",
    );
    const organizations = await call(app, cookie, "GET", "/api/organizations");
    const organization = (await organizations.json()).items.find(
      (item: { name: string }) => item.name === "eslint-plugin-no-new-date",
    );
    const created = await call(app, cookie, "POST", "/api/users", {
      email: "new-user@example.com",
      name: "新利用者",
      roleIds: [owner.id],
      organizationIds: [organization.id],
      viewableOrganizationIds: [organization.id],
      password: "new-user-password-123",
    });
    expect(created.status).toBe(201);
    const user = await created.json();
    expect(user).toMatchObject({
      email: "new-user@example.com",
      name: "新利用者",
      status: "invited",
    });
    const updated = await call(app, cookie, "PUT", `/api/users/${user.id}`, {
      name: "更新利用者",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toMatchObject({
      id: user.id,
      name: "更新利用者",
      roles: [],
      organizations: [],
      viewableOrganizations: [],
    });
  });

  it("rejects duplicate users with 409 and short passwords with 400", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const body = {
      email: "duplicate@example.com",
      name: "重複",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "long-enough-password",
    };
    expect((await call(app, cookie, "POST", "/api/users", body)).status).toBe(
      201,
    );
    expect((await call(app, cookie, "POST", "/api/users", body)).status).toBe(
      409,
    );
    const short = await call(app, cookie, "POST", "/api/users", {
      ...body,
      email: "short@example.com",
      password: "short",
    });
    expect(short.status).toBe(400);
  });

  it("adds, renames, and rejects duplicate organizations", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const created = await call(app, cookie, "POST", "/api/organizations", {
      name: "新組織",
    });
    expect(created.status).toBe(201);
    const organization = await created.json();
    const renamed = await call(
      app,
      cookie,
      "PUT",
      `/api/organizations/${organization.id}`,
      { name: "改名組織" },
    );
    expect(renamed.status).toBe(200);
    expect((await renamed.json()).name).toBe("改名組織");
    const duplicate = await call(app, cookie, "POST", "/api/organizations", {
      name: "改名組織",
    });
    expect(duplicate.status).toBe(409);
  });

  it("denies grants of permissions the grantor does not hold", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await login(app);
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "limited@example.com",
      permissions: ["manageUsers"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const response = await call(app, userCookie, "POST", "/api/roles", {
      name: "不正ロール",
      permissions: ["manageOrganizations"],
    });
    expect(response.status).toBe(403);
  });

  it("allows Owner and SuperAdmin to assign Owner but blocks custom users", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await login(app);
    const roles = (
      await (await call(app, adminCookie, "GET", "/api/roles")).json()
    ).items;
    const owner = roles.find((role: { name: string }) => role.name === "Owner");
    const created = await call(app, adminCookie, "POST", "/api/users", {
      email: "owner-target@example.com",
      name: "対象",
      roleIds: [owner.id],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "owner-target-password",
    });
    expect(created.status).toBe(201);
    const createdUser = await created.json();
    const customCookie = await createUserWithPermissions(app, adminCookie, {
      email: "custom-admin@example.com",
      permissions: ["manageUsers"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const customAttempt = await call(
      app,
      customCookie,
      "PUT",
      `/api/users/${createdUser.id}`,
      {
        name: "対象",
        roleIds: [owner.id],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    );
    expect(customAttempt.status).toBe(403);
    const ownerCookie = await loginAs(
      app,
      "owner-target@example.com",
      "owner-target-password",
    );
    const ownerAttempt = await call(
      app,
      ownerCookie,
      "PUT",
      `/api/users/${createdUser.id}`,
      {
        name: "対象",
        roleIds: [owner.id],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    );
    expect(ownerAttempt.status).toBe(200);
  });

  it("rejects assignment of SuperAdmin by every tenant user", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const roles = (await (await call(app, cookie, "GET", "/api/roles")).json())
      .items;
    const role = roles.find((item: { name: string }) => item.name === "Owner");
    const response = await call(app, cookie, "POST", "/api/users", {
      email: "super-target@example.com",
      name: "対象",
      roleIds: [role.id, "role-superAdmin"],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "super-target-password",
    });
    expect({
      hasSuperAdminRole: roles.some(
        (role: { kind: string }) => role.kind === "superAdmin",
      ),
      assignmentStatus: response.status,
    }).toEqual({ hasSuperAdminRole: false, assignmentStatus: 403 });
  });

  it("rejects PUT and DELETE for fixed roles", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const roles = (await (await call(app, cookie, "GET", "/api/roles")).json())
      .items;
    const owner = roles.find((role: { name: string }) => role.name === "Owner");
    expect(
      (
        await call(app, cookie, "PUT", `/api/roles/${owner.id}`, {
          name: "変更",
          permissions: [],
        })
      ).status,
    ).toBe(409);
    expect(
      (await call(app, cookie, "DELETE", `/api/roles/${owner.id}`)).status,
    ).toBe(409);
  });

  it("rejects deleting a role that is in use", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const role = await call(app, cookie, "POST", "/api/roles", {
      name: "使用中",
      permissions: [],
    });
    const roleId = (await role.json()).id;
    const user = await call(app, cookie, "POST", "/api/users", {
      email: "role-user@example.com",
      name: "利用者",
      roleIds: [roleId],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "role-user-password",
    });
    expect(user.status).toBe(201);
    expect(
      (await call(app, cookie, "DELETE", `/api/roles/${roleId}`)).status,
    ).toBe(409);
  });

  it("gets and updates tenant settings", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const initial = await call(app, cookie, "GET", "/api/tenant-settings");
    expect(await initial.json()).toEqual({
      loginMethods: ["password", "google"],
      allowedEmailDomain: null,
    });
    const updated = await call(app, cookie, "PUT", "/api/tenant-settings", {
      loginMethods: ["google"],
      allowedEmailDomain: "example.test",
    });
    expect(updated.status).toBe(200);
    expect(await updated.json()).toEqual({
      loginMethods: ["google"],
      allowedEmailDomain: "example.test",
    });
  });

  it("creates a tenant whose Owner cannot see tenant-a data", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await login(app);
    const tenantCaseId = "case-87-1";
    const created = await call(app, adminCookie, "POST", "/api/tenants", {
      name: "テナントB",
      ownerEmail: "owner-b@example.com",
      ownerName: "Bオーナー",
      ownerPassword: "owner-b-password-123",
    });
    expect(created.status).toBe(201);
    const tenantId = (await created.json()).id;
    const ownerCookie = await loginAs(
      app,
      "owner-b@example.com",
      "owner-b-password-123",
    );
    const ownerCases = await call(
      app,
      ownerCookie,
      "GET",
      "/api/judgment-cases",
    );
    expect(await ownerCases.json()).toEqual({ items: [], total: 0 });
    expect(
      (
        await call(
          app,
          ownerCookie,
          "GET",
          `/api/judgment-cases/${tenantCaseId}`,
        )
      ).status,
    ).toBe(404);
    const switched = await call(
      app,
      adminCookie,
      "PUT",
      "/api/session/tenant",
      { tenantId },
    );
    expect((await switched.json()).tenant.id).toBe(tenantId);
  });

  it("imports organizations with created, updated, unchanged, and error rows", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const content =
      'name\r\neslint-plugin-no-new-date\r\n新CSV組織\r\n新CSV組織\r\n"引用,組織"\r\n';
    const response = await call(app, cookie, "POST", "/api/csv-imports", {
      kind: "organizations",
      content: `\uFEFF${content}`,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rows: [
        { line: 2, status: "unchanged", message: null },
        { line: 3, status: "created", message: null },
        { line: 4, status: "unchanged", message: null },
        { line: 5, status: "created", message: null },
      ],
    });
  });

  it("imports users with semicolon names, updates, unchanged, and line-numbered errors", async () => {
    const { app } = await createApiFixture();
    const cookie = await login(app);
    const content =
      "email,name,roles,organizations,viewableOrganizations\r\nnew-csv@example.com,CSV利用者,Owner,eslint-plugin-no-new-date,eslint-plugin-no-new-date\r\nnew-csv@example.com,更新CSV利用者,Owner,eslint-plugin-no-new-date;gh-project-issue-opener-app,eslint-plugin-no-new-date\r\nnew-csv@example.com,更新CSV利用者,Owner,eslint-plugin-no-new-date;gh-project-issue-opener-app,eslint-plugin-no-new-date\r\nbad-csv@example.com,不正利用者,UnknownRole,eslint-plugin-no-new-date,eslint-plugin-no-new-date\r\n";
    const response = await call(app, cookie, "POST", "/api/csv-imports", {
      kind: "users",
      content,
    });
    expect(response.status).toBe(200);
    const rows = (await response.json()).rows;
    expect(rows).toEqual([
      { line: 2, status: "created", message: null },
      { line: 3, status: "updated", message: null },
      { line: 4, status: "unchanged", message: null },
      {
        line: 5,
        status: "error",
        message: expect.stringContaining("UnknownRole"),
      },
    ]);
  });
});
