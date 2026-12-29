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
const OWNER_EMAIL = "owner-grant@example.test";
const MANAGER_EMAIL = "manager-grant@example.test";
const PASSWORD = "grant-password-123";

const setUp = async (paidSaasEnabled: boolean) => {
  const { app, dependencies } = await createApiFixture();
  const adminCookie = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
  const consultRole = (await (
    await call(app, adminCookie, "POST", "/api/roles", {
      name: "相談だけの役割",
      permissions: ["consult"],
    })
  ).json()) as { id: string };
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
  dependencies.paidSaas = {
    ...dependencies.paidSaas,
    enabled: paidSaasEnabled,
  };
  return {
    app,
    adminCookie,
    ownerCookie,
    managerCookie,
    consultRoleId: consultRole.id,
  };
};

type Actor = "owner" | "manager" | "superAdmin";

const cases: {
  name: string;
  actor: Actor;
  request: (world: Awaited<ReturnType<typeof setUp>>) => {
    method: string;
    path: string;
    body?: unknown;
  };
  statusWhenOn: number;
  statusWhenOff: number;
}[] = [
  {
    name: "the Owner creates a role with a permission it holds",
    actor: "owner",
    request: () => ({
      method: "POST",
      path: "/api/roles",
      body: { name: "閲覧の役割", permissions: ["viewJudgmentCases"] },
    }),
    statusWhenOn: 201,
    statusWhenOff: 201,
  },
  {
    name: "a superAdmin without the permission can grant it when the flag is on",
    actor: "superAdmin",
    request: () => ({
      method: "POST",
      path: "/api/roles",
      body: { name: "閲覧の役割", permissions: ["viewJudgmentCases"] },
    }),
    statusWhenOn: 201,
    statusWhenOff: 201,
  },
  {
    name: "a manager cannot create a role with a permission it lacks",
    actor: "manager",
    request: () => ({
      method: "POST",
      path: "/api/roles",
      body: { name: "相談の役割", permissions: ["consult"] },
    }),
    statusWhenOn: 403,
    statusWhenOff: 403,
  },
  {
    name: "a manager cannot update the Owner role",
    actor: "manager",
    request: () => ({
      method: "PUT",
      path: `/api/roles/${OWNER_ROLE_ID}`,
      body: { name: "変更", permissions: ["viewJudgmentCases"] },
    }),
    statusWhenOn: 403,
    statusWhenOff: 409,
  },
  {
    name: "a manager cannot delete the Owner role",
    actor: "manager",
    request: () => ({ method: "DELETE", path: `/api/roles/${OWNER_ROLE_ID}` }),
    statusWhenOn: 403,
    statusWhenOff: 409,
  },
  {
    name: "a manager cannot assign the Owner role to a user",
    actor: "manager",
    request: () => ({
      method: "POST",
      path: "/api/users",
      body: {
        email: "new-owner@example.test",
        name: "新規",
        password: PASSWORD,
        roleIds: [OWNER_ROLE_ID],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    }),
    statusWhenOn: 403,
    statusWhenOff: 403,
  },
  {
    name: "a manager cannot assign a role holding a permission it lacks to a user",
    actor: "manager",
    request: (world) => ({
      method: "POST",
      path: "/api/users",
      body: {
        email: "new-consult@example.test",
        name: "新規",
        password: PASSWORD,
        roleIds: [world.consultRoleId],
        organizationIds: [],
        viewableOrganizationIds: [],
      },
    }),
    statusWhenOn: 403,
    statusWhenOff: 201,
  },
];

describe.each([true, false])(
  "role grant checks with paid SaaS enabled=%s",
  (enabled) => {
    it.each(cases)("$name", async (scenario) => {
      const world = await setUp(enabled);
      const cookie = {
        owner: world.ownerCookie,
        manager: world.managerCookie,
        superAdmin: world.adminCookie,
      }[scenario.actor];
      const { method, path, body } = scenario.request(world);
      const response = await call(world.app, cookie, method, path, body);
      expect(response.status).toBe(
        enabled ? scenario.statusWhenOn : scenario.statusWhenOff,
      );
    });
  },
);
