import { describe, expect, it } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const ADMIN_EMAIL = "admin@example.com";
const ADMIN_PASSWORD = "correct-password-123";
const PAID_CODES = ["manageSubscription", "viewAuditLog", "exportTenantData"];
const BASELINE_CODES = [
  "viewJudgmentCases",
  "viewJudgmentCriteria",
  "consult",
  "recordJudgment",
  "registerDocuments",
  "manageUsers",
  "manageOrganizations",
  "manageTenantSettings",
  "manageTenants",
];

const setUp = async (paidSaasEnabled: boolean) => {
  const { app, dependencies } = await createApiFixture();
  const adminCookie = await loginAs(app, ADMIN_EMAIL, ADMIN_PASSWORD);
  dependencies.paidSaas = {
    ...dependencies.paidSaas,
    enabled: paidSaasEnabled,
  };
  return { app, adminCookie };
};

describe("paid permission codes in the role routes", () => {
  it("refuses the paid codes like unknown codes when the flag is off", async () => {
    const { app, adminCookie } = await setUp(false);

    const response = await call(app, adminCookie, "POST", "/api/roles", {
      name: "相談だけの役割",
      permissions: ["consult", ...PAID_CODES],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ permissions: ["consult"] });
  });

  it("refuses the paid codes on update when the flag is off", async () => {
    const { app, adminCookie } = await setUp(false);
    const created = (await (
      await call(app, adminCookie, "POST", "/api/roles", {
        name: "閲覧の役割",
        permissions: ["viewJudgmentCases"],
      })
    ).json()) as { id: string };

    const response = await call(
      app,
      adminCookie,
      "PUT",
      `/api/roles/${created.id}`,
      { name: "閲覧の役割", permissions: ["viewJudgmentCases", ...PAID_CODES] },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      permissions: ["viewJudgmentCases"],
    });
  });

  it("accepts the paid codes when the flag is on", async () => {
    const { app, adminCookie } = await setUp(true);

    const response = await call(app, adminCookie, "POST", "/api/roles", {
      name: "契約の担当",
      permissions: PAID_CODES,
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ permissions: PAID_CODES });
  });
});

describe("GET /api/permissions", () => {
  it("lists exactly the baseline codes when the flag is off", async () => {
    const { app, adminCookie } = await setUp(false);

    const response = await call(app, adminCookie, "GET", "/api/permissions");

    expect(response.status).toBe(200);
    const items = (await response.json()) as { code: string }[];
    expect(items.map((item) => item.code)).toEqual(BASELINE_CODES);
  });

  it("lists the paid codes with Japanese labels when the flag is on", async () => {
    const { app, adminCookie } = await setUp(true);

    const response = await call(app, adminCookie, "GET", "/api/permissions");

    expect(response.status).toBe(200);
    const items = (await response.json()) as { code: string; label: string }[];
    expect(
      items
        .filter((item) => PAID_CODES.includes(item.code))
        .map((item) => [item.code, item.label]),
    ).toEqual([
      ["manageSubscription", "契約の管理"],
      ["viewAuditLog", "監査ログの閲覧"],
      ["exportTenantData", "データのエクスポート"],
    ]);
  });
});
