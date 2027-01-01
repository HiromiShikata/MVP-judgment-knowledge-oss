import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const ADMIN_EMAIL = "admin@example.com";
const ADMIN_PASSWORD = "correct-password-123";
const OWNER_ROLE_ID = "role-owner-tenant-a";
const OWNER_EMAIL = "owner-super-grant@example.test";
const MANAGER_EMAIL = "manager-super-grant@example.test";
const PASSWORD = "grant-password-123";
const NEW_USER_EMAIL = "new-super-grant@example.test";

const setUp = async () => {
  const { app, dependencies } = await createApiFixture();
  const adminCookie = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
  const ownerCreated = await call(app, adminCookie, "POST", "/api/users", {
    email: OWNER_EMAIL,
    name: "オーナー",
    password: PASSWORD,
    roleIds: [OWNER_ROLE_ID],
    organizationIds: [],
    viewableOrganizationIds: [],
  });
  expect(ownerCreated.status).toBe(201);
  const ownerCookie = await loginAs(app, OWNER_EMAIL, PASSWORD);
  const managerCookie = await createUserWithPermissions(app, ownerCookie, {
    email: MANAGER_EMAIL,
    permissions: ["manageUsers", "viewJudgmentCases"],
    viewableOrganizationNames: [],
    organizationNames: [],
  });
  dependencies.paidSaas = { ...dependencies.paidSaas, enabled: true };
  return { app, adminCookie, ownerCookie, managerCookie };
};

const newUserBody = (roleIds: string[]) => ({
  email: NEW_USER_EMAIL,
  name: "新規",
  password: PASSWORD,
  roleIds,
  organizationIds: [],
  viewableOrganizationIds: [],
});

describe("SuperAdmin grants through manageTenants", () => {
  it("creates a role with the permissions of a tenant the SuperAdmin does not hold itself", async () => {
    const { app, adminCookie } = await setUp();

    const response = await call(app, adminCookie, "POST", "/api/roles", {
      name: "契約の担当",
      permissions: ["manageSubscription", "viewAuditLog", "exportTenantData"],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      permissions: ["manageSubscription", "viewAuditLog", "exportTenantData"],
    });
  });

  it("assigns the Owner role to a user", async () => {
    const { app, adminCookie } = await setUp();

    const response = await call(
      app,
      adminCookie,
      "POST",
      "/api/users",
      newUserBody([OWNER_ROLE_ID]),
    );

    expect(response.status).toBe(201);
  });

  it("keeps a manager limited to the permissions it holds", async () => {
    const { app, managerCookie } = await setUp();

    const roleResponse = await call(app, managerCookie, "POST", "/api/roles", {
      name: "契約の担当",
      permissions: ["manageSubscription"],
    });
    const ownerResponse = await call(
      app,
      managerCookie,
      "POST",
      "/api/users",
      newUserBody([OWNER_ROLE_ID]),
    );

    expect(roleResponse.status).toBe(403);
    expect(ownerResponse.status).toBe(403);
  });

  it("lets the Owner grant the paid permissions it holds", async () => {
    const { app, ownerCookie } = await setUp();

    const response = await call(app, ownerCookie, "POST", "/api/roles", {
      name: "契約の担当",
      permissions: ["manageSubscription"],
    });

    expect(response.status).toBe(201);
  });
});
