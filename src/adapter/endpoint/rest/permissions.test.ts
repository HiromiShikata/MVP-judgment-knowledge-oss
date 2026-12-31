import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
} from "./testSupport/apiFixture.js";

const protectedEndpoints = [
  ["GET", "/api/organizations", "viewJudgmentCases", undefined],
  ["POST", "/api/organizations", "manageOrganizations", { name: "追加組織" }],
  [
    "PUT",
    "/api/organizations/org-id",
    "manageOrganizations",
    { name: "更新組織" },
  ],
  ["GET", "/api/judgment-cases", "viewJudgmentCases", undefined],
  ["GET", "/api/judgment-cases/case-id", "viewJudgmentCases", undefined],
  ["GET", "/api/judgment-criteria", "viewJudgmentCriteria", undefined],
  ["POST", "/api/consultations", "consult", { situation: "相談したい状況" }],
  ["GET", "/api/consultations", "consult", undefined],
  ["GET", "/api/consultations/consultation-id", "consult", undefined],
  [
    "PUT",
    "/api/consultations/consultation-id/judgment",
    "recordJudgment",
    {
      decision: "判断",
      reason: "理由",
      organizationId: "organization-id",
      criterionIds: ["criterion-id"],
      newCriterionNames: [],
    },
  ],
  ["GET", "/api/documents", "registerDocuments", undefined],
  [
    "POST",
    "/api/documents",
    "registerDocuments",
    { title: "登録資料", url: "https://example.test/new.pdf" },
  ],
  ["GET", "/api/documents/document-id/file", "registerDocuments", undefined],
  ["POST", "/api/documents/document-id/extractions", "registerDocuments", {}],
  [
    "PUT",
    "/api/documents/document-id/status",
    "registerDocuments",
    { status: "extracted" },
  ],
  ["GET", "/api/users", "manageUsers", undefined],
  [
    "POST",
    "/api/users",
    "manageUsers",
    {
      email: "new@example.com",
      name: "新規",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
      password: "new-password-123",
    },
  ],
  [
    "PUT",
    "/api/users/user-id",
    "manageUsers",
    {
      name: "更新",
      roleIds: [],
      organizationIds: [],
      viewableOrganizationIds: [],
    },
  ],
  ["GET", "/api/permissions", "manageUsers", undefined],
  ["GET", "/api/roles", "manageUsers", undefined],
  ["GET", "/api/roles/role-id", "manageUsers", undefined],
  [
    "POST",
    "/api/roles",
    "manageUsers",
    { name: "新規ロール", permissions: [] },
  ],
  [
    "PUT",
    "/api/roles/role-id",
    "manageUsers",
    { name: "更新ロール", permissions: [] },
  ],
  ["DELETE", "/api/roles/role-id", "manageUsers", undefined],
  [
    "POST",
    "/api/csv-imports",
    "manageOrganizations",
    { kind: "organizations", content: "name\n組織" },
  ],
  [
    "POST",
    "/api/csv-imports",
    "manageUsers",
    {
      kind: "users",
      content:
        "email,name,roles,organizations,viewableOrganizations\nnew@example.com,新規,,,",
    },
  ],
  ["GET", "/api/tenant-settings", "manageTenantSettings", undefined],
  [
    "PUT",
    "/api/tenant-settings",
    "manageTenantSettings",
    { loginMethods: ["password"], allowedEmailDomain: null },
  ],
  ["GET", "/api/tenants", "manageTenants", undefined],
  [
    "POST",
    "/api/tenants",
    "manageTenants",
    {
      name: "新テナント",
      ownerEmail: "new-owner@example.com",
      ownerName: "新Owner",
    },
  ],
  ["PUT", "/api/session/tenant", "manageTenants", { tenantId: "tenant-a" }],
] as const;

describe("REST permission boundaries", () => {
  it.each(protectedEndpoints)(
    "%s %s requires %s",
    async (method, path, permission, body) => {
      const { app } = await createApiFixture();
      const adminCookie = await loginAs(
        app,
        "admin@example.com",
        "correct-password-123",
      );
      const missingCookie = await createUserWithPermissions(app, adminCookie, {
        email: `missing-${permission}-${method}-${path.replaceAll("/", "-")}@example.com`,
        permissions: [],
        viewableOrganizationNames: ["開発一課", "品質保証課"],
        organizationNames: ["開発一課"],
      });
      const onlyCookie = await createUserWithPermissions(app, adminCookie, {
        email: `only-${permission}-${method}-${path.replaceAll("/", "-")}@example.com`,
        permissions: [permission],
        viewableOrganizationNames: ["開発一課", "品質保証課"],
        organizationNames: ["開発一課"],
      });
      expect((await call(app, missingCookie, method, path, body)).status).toBe(
        403,
      );
      const onlyResponse = await call(app, onlyCookie, method, path, body);
      expect([401, 403]).not.toContain(onlyResponse.status);
    },
  );

  it.each(protectedEndpoints)(
    "%s %s rejects an unauthenticated request with 401",
    async (method, path, _permission, body) => {
      const { app } = await createApiFixture();
      const response = await call(app, "", method, path, body);
      expect(response.status).toBe(401);
    },
  );
});
