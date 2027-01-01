import { describe, expect, it } from "vitest";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const keys = (value: object) => Object.keys(value).sort();

const setup = async () => {
  const { app } = await createApiFixture({
    documentExtraction: {
      extractJudgmentCases: async () => [
        {
          situation: "抽出状況",
          decision: "抽出判断",
          reason: "抽出理由",
          page: 1,
          quote: "抽出引用",
          criteria: [],
          deciders: [],
        },
      ],
    },
  });
  const cookie = await loginAs(
    app,
    "admin@example.com",
    "correct-password-123",
  );
  return { app, cookie };
};

const createRole = async (app: Parameters<typeof call>[0], cookie: string) =>
  (
    await call(app, cookie, "POST", "/api/roles", {
      name: "追加ロール",
      permissions: [],
    })
  ).json();

const createOrganization = async (
  app: Parameters<typeof call>[0],
  cookie: string,
) =>
  (
    await call(app, cookie, "POST", "/api/organizations", {
      name: "追加組織",
    })
  ).json();

const createUser = async (
  app: Parameters<typeof call>[0],
  cookie: string,
  roleId: string,
  organizationId: string,
) =>
  (
    await call(app, cookie, "POST", "/api/users", {
      email: "shape-user@example.com",
      name: "形状利用者",
      password: "shape-password-123",
      roleIds: [roleId],
      organizationIds: [organizationId],
      viewableOrganizationIds: [organizationId],
    })
  ).json();

const createConsultation = async (
  app: Parameters<typeof call>[0],
  cookie: string,
) =>
  (
    await call(app, cookie, "POST", "/api/consultations", {
      situation: "形状確認相談",
    })
  ).json();

const createDocument = async (
  app: Parameters<typeof call>[0],
  cookie: string,
) =>
  (
    await call(app, cookie, "POST", "/api/documents", {
      title: "形状資料",
      url: "https://example.test/shape.pdf",
    })
  ).json();

const createTenant = async (app: Parameters<typeof call>[0], cookie: string) =>
  (
    await call(app, cookie, "POST", "/api/tenants", {
      name: "形状テナント",
      ownerEmail: "shape-owner@example.com",
      ownerName: "形状オーナー",
      ownerPassword: "shape-owner-password-123",
    })
  ).json();

describe("REST response shapes", () => {
  it("returns the session keys from POST /api/session", async () => {
    const { app } = await setup();
    const sessionCreate = await app.request(
      new Request("https://app.example/api/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          password: "correct-password-123",
        }),
      }),
    );
    expect(keys(await sessionCreate.json())).toEqual([
      "isSuperAdmin",
      "permissions",
      "tenant",
      "tenants",
      "totpEnabled",
      "user",
    ]);
  });

  it("returns the session keys from GET /api/session", async () => {
    const { app, cookie } = await setup();
    const session = await (
      await call(app, cookie, "GET", "/api/session")
    ).json();
    expect(keys(session)).toEqual([
      "features",
      "isSuperAdmin",
      "permissions",
      "tenant",
      "tenants",
      "totpEnabled",
      "user",
    ]);
    expect(keys(session.features)).toEqual(["documentExtraction"]);
    expect(session.features.documentExtraction).toBe(true);
    expect(keys(session.user)).toEqual([
      "email",
      "id",
      "name",
      "organizationIds",
    ]);
    expect(keys(session.tenant)).toEqual(["id", "name"]);
    expect(keys(session.tenants[0])).toEqual(["id", "name"]);
  });

  it("returns the me keys from GET /api/me", async () => {
    const { app, cookie } = await setup();
    const me = await (await call(app, cookie, "GET", "/api/me")).json();
    expect(keys(me)).toEqual([
      "isSuperAdmin",
      "permissions",
      "tenant",
      "tenants",
      "totpEnabled",
      "user",
    ]);
    expect(keys(me.user)).toEqual(["email", "id", "name", "organizationIds"]);
  });

  it("returns the me keys from PUT /api/me", async () => {
    const { app, cookie } = await setup();
    const meUpdate = await (
      await call(app, cookie, "PUT", "/api/me", { name: "更新管理者" })
    ).json();
    expect(keys(meUpdate)).toEqual([
      "isSuperAdmin",
      "permissions",
      "tenant",
      "tenants",
      "totpEnabled",
      "user",
    ]);
    expect(keys(meUpdate.user)).toEqual([
      "email",
      "id",
      "name",
      "organizationIds",
    ]);
  });

  it("returns an array from GET /api/permissions", async () => {
    const { app, cookie } = await setup();
    const permissions = await (
      await call(app, cookie, "GET", "/api/permissions")
    ).json();
    expect(Array.isArray(permissions)).toBe(true);
  });

  it("returns the tenant settings keys from GET /api/tenant-settings", async () => {
    const { app, cookie } = await setup();
    const settings = await (
      await call(app, cookie, "GET", "/api/tenant-settings")
    ).json();
    expect(keys(settings)).toEqual([
      "allowedEmailDomain",
      "googleLoginAvailable",
      "loginMethods",
    ]);
  });

  it("returns the tenant settings keys from PUT /api/tenant-settings", async () => {
    const { app, cookie } = await setup();
    const settingsUpdate = await (
      await call(app, cookie, "PUT", "/api/tenant-settings", {
        loginMethods: ["password"],
        allowedEmailDomain: null,
      })
    ).json();
    expect(keys(settingsUpdate)).toEqual([
      "allowedEmailDomain",
      "loginMethods",
    ]);
  });

  it("returns the paged keys from GET /api/users", async () => {
    const { app, cookie } = await setup();
    const users = await (await call(app, cookie, "GET", "/api/users")).json();
    expect(keys(users)).toEqual(["items", "total"]);
  });

  it("returns the paged role keys from GET /api/roles", async () => {
    const { app, cookie } = await setup();
    const roles = await (await call(app, cookie, "GET", "/api/roles")).json();
    expect(keys(roles)).toEqual(["items", "total"]);
    expect(keys(roles.items[0])).toEqual([
      "id",
      "kind",
      "name",
      "permissions",
      "tenantId",
      "userCount",
    ]);
  });

  it("returns the role keys from POST /api/roles", async () => {
    const { app, cookie } = await setup();
    const role = await createRole(app, cookie);
    expect(keys(role)).toEqual([
      "id",
      "kind",
      "name",
      "permissions",
      "tenantId",
      "userCount",
    ]);
  });

  it("returns the role keys from GET /api/roles/:id", async () => {
    const { app, cookie } = await setup();
    const role = await createRole(app, cookie);
    const roleGet = await (
      await call(app, cookie, "GET", `/api/roles/${role.id}`)
    ).json();
    expect(keys(roleGet)).toEqual([
      "id",
      "kind",
      "name",
      "permissions",
      "tenantId",
      "userCount",
    ]);
  });

  it("returns the role keys from PUT /api/roles/:id", async () => {
    const { app, cookie } = await setup();
    const role = await createRole(app, cookie);
    const roleUpdate = await (
      await call(app, cookie, "PUT", `/api/roles/${role.id}`, {
        name: "更新ロール",
        permissions: [],
      })
    ).json();
    expect(keys(roleUpdate)).toEqual([
      "id",
      "kind",
      "name",
      "permissions",
      "tenantId",
    ]);
  });

  it("returns the paged organization keys from GET /api/organizations", async () => {
    const { app, cookie } = await setup();
    const organizations = await (
      await call(app, cookie, "GET", "/api/organizations")
    ).json();
    expect(keys(organizations)).toEqual(["items", "total"]);
    expect(keys(organizations.items[0])).toEqual([
      "documentTitles",
      "id",
      "judgmentCaseCount",
      "name",
      "userCount",
    ]);
  });

  it("returns the organization keys from POST /api/organizations", async () => {
    const { app, cookie } = await setup();
    const organization = await createOrganization(app, cookie);
    expect(keys(organization)).toEqual([
      "id",
      "judgmentCaseCount",
      "name",
      "tenantId",
      "userCount",
    ]);
  });

  it("returns the organization keys from PUT /api/organizations/:id", async () => {
    const { app, cookie } = await setup();
    const organization = await createOrganization(app, cookie);
    const organizationUpdate = await (
      await call(app, cookie, "PUT", `/api/organizations/${organization.id}`, {
        name: "更新組織",
      })
    ).json();
    expect(keys(organizationUpdate)).toEqual([
      "id",
      "judgmentCaseCount",
      "name",
      "tenantId",
      "userCount",
    ]);
  });

  it("returns the user keys from POST /api/users", async () => {
    const { app, cookie } = await setup();
    const role = await createRole(app, cookie);
    const organization = await createOrganization(app, cookie);
    const user = await createUser(app, cookie, role.id, organization.id);
    expect(keys(user)).toEqual([
      "email",
      "id",
      "name",
      "organizations",
      "roles",
      "status",
      "viewableOrganizations",
    ]);
  });

  it("returns the user keys from PUT /api/users/:id", async () => {
    const { app, cookie } = await setup();
    const role = await createRole(app, cookie);
    const organization = await createOrganization(app, cookie);
    const user = await createUser(app, cookie, role.id, organization.id);
    const userUpdate = await (
      await call(app, cookie, "PUT", `/api/users/${user.id}`, {
        name: "更新形状利用者",
        roleIds: [role.id],
        organizationIds: [organization.id],
        viewableOrganizationIds: [organization.id],
      })
    ).json();
    expect(keys(userUpdate)).toEqual([
      "email",
      "id",
      "name",
      "organizations",
      "roles",
      "status",
      "viewableOrganizations",
    ]);
  });

  it("returns the csv import keys from POST /api/csv-imports", async () => {
    const { app, cookie } = await setup();
    const csv = await (
      await call(app, cookie, "POST", "/api/csv-imports", {
        kind: "organizations",
        content: "name\nCSV組織",
      })
    ).json();
    expect(keys(csv)).toEqual(["rows"]);
    expect(keys(csv.rows[0])).toEqual(["line", "message", "status"]);
  });

  it("returns the paged tenant keys from GET /api/tenants", async () => {
    const { app, cookie } = await setup();
    const tenants = await (
      await call(app, cookie, "GET", "/api/tenants")
    ).json();
    expect(keys(tenants)).toEqual(["items", "total"]);
    expect(keys(tenants.items[0])).toEqual([
      "id",
      "name",
      "ownerEmails",
      "ownerNames",
      "userCount",
    ]);
  });

  it("returns the tenant keys from POST /api/tenants", async () => {
    const { app, cookie } = await setup();
    const tenant = await createTenant(app, cookie);
    expect(keys(tenant)).toEqual(["id", "name"]);
  });

  it("returns the paged judgment case keys from GET /api/judgment-cases", async () => {
    const { app, cookie } = await setup();
    const cases = await (
      await call(app, cookie, "GET", "/api/judgment-cases")
    ).json();
    expect(keys(cases)).toEqual(["items", "total"]);
    expect(keys(cases.items[0])).toEqual([
      "citation",
      "criteria",
      "decidedOn",
      "deciders",
      "decision",
      "id",
      "reason",
      "situation",
    ]);
    expect(keys(cases.items[0].deciders[0])).toEqual([
      "name",
      "organizationName",
    ]);
    expect(keys(cases.items[0].criteria[0])).toEqual(["id", "name"]);
    expect(keys(cases.items[0].citation)).toEqual([
      "documentId",
      "documentTitle",
      "page",
      "quote",
      "url",
    ]);
  });

  it("returns the judgment case keys from GET /api/judgment-cases/:id", async () => {
    const { app, cookie } = await setup();
    const cases = await (
      await call(app, cookie, "GET", "/api/judgment-cases")
    ).json();
    const judgmentCase = await (
      await call(app, cookie, "GET", `/api/judgment-cases/${cases.items[0].id}`)
    ).json();
    expect(keys(judgmentCase)).toEqual([
      "citation",
      "criteria",
      "decidedOn",
      "deciders",
      "decision",
      "id",
      "reason",
      "situation",
    ]);
  });

  it("returns the paged judgment criterion keys from GET /api/judgment-criteria", async () => {
    const { app, cookie } = await setup();
    const criteria = await (
      await call(app, cookie, "GET", "/api/judgment-criteria")
    ).json();
    expect(keys(criteria)).toEqual(["items", "total"]);
    expect(keys(criteria.items[0])).toEqual([
      "id",
      "judgmentCaseCount",
      "name",
      "organizationNames",
      "tenantId",
    ]);
  });

  it("returns the consultation keys from POST /api/consultations", async () => {
    const { app, cookie } = await setup();
    const consultation = await (
      await call(app, cookie, "POST", "/api/consultations", {
        situation: "形状確認相談",
      })
    ).json();
    expect(keys(consultation)).toEqual([
      "askedBy",
      "createdAt",
      "id",
      "judgmentCases",
      "recordedJudgment",
      "situation",
    ]);
    expect(keys(consultation.askedBy)).toEqual(["id", "name"]);
    expect(keys(consultation.judgmentCases[0])).toEqual([
      "citation",
      "criteria",
      "decidedOn",
      "deciders",
      "decision",
      "id",
      "reason",
      "similarity",
      "situation",
    ]);
  });

  it("returns the paged consultation keys from GET /api/consultations", async () => {
    const { app, cookie } = await setup();
    await createConsultation(app, cookie);
    const consultationList = await (
      await call(app, cookie, "GET", "/api/consultations")
    ).json();
    expect(keys(consultationList)).toEqual(["items", "total"]);
    expect(keys(consultationList.items[0])).toEqual([
      "askedBy",
      "createdAt",
      "id",
      "recorded",
      "situation",
    ]);
  });

  it("returns the consultation detail keys from GET /api/consultations/:id", async () => {
    const { app, cookie } = await setup();
    const consultation = await createConsultation(app, cookie);
    const consultationDetail = await (
      await call(app, cookie, "GET", `/api/consultations/${consultation.id}`)
    ).json();
    expect(keys(consultationDetail)).toEqual([
      "askedBy",
      "createdAt",
      "id",
      "judgmentCases",
      "recordedJudgment",
      "situation",
    ]);
  });

  it("returns the recorded judgment keys from PUT /api/consultations/:id/judgment", async () => {
    const { app, cookie } = await setup();
    const role = await (
      await call(app, cookie, "POST", "/api/roles", {
        name: "記録形状ロール",
        permissions: [
          "consult",
          "recordJudgment",
          "viewJudgmentCases",
          "viewJudgmentCriteria",
        ],
      })
    ).json();
    const organization = await createOrganization(app, cookie);
    await createUser(app, cookie, role.id, organization.id);
    const recorderCookie = await loginAs(
      app,
      "shape-user@example.com",
      "shape-password-123",
    );
    const consultation = await createConsultation(app, recorderCookie);
    const judgment = await (
      await call(
        app,
        recorderCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        {
          decision: "形状判断",
          reason: "形状理由",
          organizationId: organization.id,
          criterionIds: [],
          newCriterionNames: ["形状軸"],
        },
      )
    ).json();
    expect(keys(judgment)).toEqual([
      "askedBy",
      "createdAt",
      "id",
      "judgmentCases",
      "recordedJudgment",
      "situation",
    ]);
    expect(keys(judgment.recordedJudgment)).toEqual([
      "criteria",
      "decidedOn",
      "deciders",
      "decision",
      "judgmentCaseId",
      "organizationId",
      "reason",
    ]);
  });

  it("returns the paged document keys from GET /api/documents", async () => {
    const { app, cookie } = await setup();
    const documents = await (
      await call(app, cookie, "GET", "/api/documents")
    ).json();
    expect(keys(documents)).toEqual(["items", "total"]);
    expect(keys(documents.items[0])).toEqual([
      "extractionStale",
      "id",
      "judgmentCaseCount",
      "judgmentCriterionCount",
      "kind",
      "pageCount",
      "status",
      "title",
      "url",
    ]);
  });

  it("returns the document keys from POST /api/documents", async () => {
    const { app, cookie } = await setup();
    const document = await createDocument(app, cookie);
    expect(keys(document)).toEqual([
      "id",
      "judgmentCaseCount",
      "judgmentCriterionCount",
      "kind",
      "pageCount",
      "status",
      "title",
      "url",
    ]);
  });

  it("returns the extraction keys from POST /api/documents/:id/extractions", async () => {
    const { app, cookie } = await setup();
    const document = await createDocument(app, cookie);
    const extraction = await (
      await call(
        app,
        cookie,
        "POST",
        `/api/documents/${document.id}/extractions`,
      )
    ).json();
    expect(keys(extraction)).toEqual(["status"]);
  });

  it("returns the status keys from PUT /api/documents/:id/status", async () => {
    const { app, cookie } = await setup();
    const document = await createDocument(app, cookie);
    await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    const status = await (
      await call(app, cookie, "PUT", `/api/documents/${document.id}/status`, {
        status: "extracted",
      })
    ).json();
    expect(keys(status)).toEqual(["id", "status"]);
  });

  it("returns the dashboard keys from GET /api/dashboard", async () => {
    const { app, cookie } = await setup();
    const dashboard = await (
      await call(app, cookie, "GET", "/api/dashboard")
    ).json();
    expect(keys(dashboard)).toEqual([
      "documentsAwaitingReviewCount",
      "extractedDocumentCount",
      "judgmentCaseCount",
      "judgmentCriterionCount",
      "organizationCaseCounts",
      "unrecordedConsultationCount",
    ]);
    expect(keys(dashboard.organizationCaseCounts[0])).toEqual([
      "judgmentCaseCount",
      "name",
      "organizationId",
    ]);
  });

  it("returns the session keys from PUT /api/session/tenant", async () => {
    const { app, cookie } = await setup();
    const tenant = await createTenant(app, cookie);
    const switched = await (
      await call(app, cookie, "PUT", "/api/session/tenant", {
        tenantId: tenant.id,
      })
    ).json();
    expect(keys(switched)).toEqual([
      "isSuperAdmin",
      "permissions",
      "tenant",
      "tenants",
      "totpEnabled",
      "user",
    ]);
  });
});
