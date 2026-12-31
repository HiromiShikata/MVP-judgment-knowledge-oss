import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
  seedJudgmentCases,
} from "./testSupport/apiFixture.js";

const viewableOrganization = "eslint-plugin-no-new-date";
const otherOrganization = "gh-project-issue-opener-app";

const casesOf = (organization: string) =>
  seedJudgmentCases.filter((item) => item.organization === organization);
const viewableCases = casesOf(viewableOrganization);
const viewableCriterionNames = [
  ...new Set(viewableCases.flatMap((item) => item.criteria)),
].sort();

const createViewer = async () => {
  const { app } = await createApiFixture();
  const adminCookie = await loginAs(
    app,
    "admin@example.com",
    "correct-password-123",
  );
  const viewerCookie = await createUserWithPermissions(app, adminCookie, {
    email: "viewer@example.com",
    permissions: ["viewJudgmentCases", "viewJudgmentCriteria"],
    viewableOrganizationNames: [viewableOrganization],
    organizationNames: [otherOrganization],
  });
  return { app, viewerCookie };
};

describe("judgment knowledge visibility REST API", () => {
  it("lists only cases in the user's viewable organization", async () => {
    const { app, viewerCookie } = await createViewer();
    const response = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-cases",
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.total).toBe(viewableCases.length);
    expect(
      body.items.map((item: { situation: string }) => item.situation).sort(),
    ).toEqual(viewableCases.map((item) => item.situation).sort());
  });

  it("returns 404 for a case outside the user's viewable organization", async () => {
    const { app, viewerCookie } = await createViewer();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const allCases = await call(app, adminCookie, "GET", "/api/judgment-cases");
    const outsideCase = (await allCases.json()).items.find(
      (item: { deciders: { organizationName: string }[] }) =>
        item.deciders[0].organizationName === otherOrganization,
    );
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases/${outsideCase.id}`,
    );
    expect(response.status).toBe(404);
  });

  it("lists visible criteria with exact names and visible case counts", async () => {
    const { app, viewerCookie } = await createViewer();
    const response = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-criteria",
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.total).toBe(viewableCriterionNames.length);
    expect(
      body.items.map((item: { name: string }) => item.name).sort(),
    ).toEqual(viewableCriterionNames);
    for (const item of body.items as {
      name: string;
      judgmentCaseCount: number;
      organizationNames: string[];
    }[]) {
      expect({
        name: item.name,
        judgmentCaseCount: item.judgmentCaseCount,
        organizationNames: item.organizationNames,
      }).toEqual({
        name: item.name,
        judgmentCaseCount: viewableCases.filter((judgmentCase) =>
          judgmentCase.criteria.includes(item.name),
        ).length,
        organizationNames: [viewableOrganization],
      });
    }
  });

  it("lists only visible organizations with exact counts", async () => {
    const { app, viewerCookie } = await createViewer();
    const response = await call(app, viewerCookie, "GET", "/api/organizations");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      total: 1,
      items: [
        {
          name: viewableOrganization,
          userCount: 0,
          judgmentCaseCount: viewableCases.length,
          documentTitles: [
            ...new Set(viewableCases.map((item) => item.sourceTitle)),
          ].sort(),
        },
      ],
    });
  });

  it("returns no document titles for a visible organization without documents", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const organizationResponse = await call(
      app,
      adminCookie,
      "POST",
      "/api/organizations",
      { name: "empty-document-organization" },
    );
    expect(organizationResponse.status).toBe(201);
    await createUserWithPermissions(app, adminCookie, {
      email: "empty-document-viewer@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["empty-document-organization"],
      organizationNames: [],
    });
    const viewerCookie = await loginAs(
      app,
      "empty-document-viewer@example.com",
      "viewer-password-123",
    );

    const response = await call(app, viewerCookie, "GET", "/api/organizations");

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      total: 1,
      items: [
        {
          name: "empty-document-organization",
          documentTitles: [],
        },
      ],
    });
  });

  it("returns dashboard counts calculated from visible data", async () => {
    const { app, viewerCookie } = await createViewer();
    const response = await call(app, viewerCookie, "GET", "/api/dashboard");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      judgmentCaseCount: viewableCases.length,
      judgmentCriterionCount: viewableCriterionNames.length,
      extractedDocumentCount: null,
      organizationCaseCounts: [
        { name: viewableOrganization, judgmentCaseCount: viewableCases.length },
      ],
    });
  });

  it("filters cases by organization identifier", async () => {
    const { app, viewerCookie } = await createViewer();
    const organizationsResponse = await call(
      app,
      viewerCookie,
      "GET",
      "/api/organizations",
    );
    const organizationId = (await organizationsResponse.json()).items.find(
      (item: { name: string }) => item.name === viewableOrganization,
    ).id;
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?organization=${organizationId}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).total).toBe(viewableCases.length);
  });

  it("filters cases by criterion identifier", async () => {
    const { app, viewerCookie } = await createViewer();
    const criteriaResponse = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-criteria",
    );
    const criterionId = (await criteriaResponse.json()).items.find(
      (item: { name: string }) => item.name === "後方互換性",
    ).id;
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?criterion=${criterionId}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).total).toBe(
      viewableCases.filter((item) => item.criteria.includes("後方互換性"))
        .length,
    );
  });

  it("filters cases by q", async () => {
    const { app, viewerCookie } = await createViewer();
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?q=${encodeURIComponent("整形差分")}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).items).toMatchObject(
      viewableCases
        .filter((item) => item.situation.includes("整形差分"))
        .map((item) => ({ situation: item.situation })),
    );
  });

  it("filters cases by a full situation sentence", async () => {
    const { app, viewerCookie } = await createViewer();
    const sentence = viewableCases[0].situation;
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?q=${encodeURIComponent(sentence)}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).items).toMatchObject(
      viewableCases
        .filter((item) => item.situation.includes(sentence))
        .map((item) => ({ situation: item.situation })),
    );
  });

  it("filters cases by document identifier", async () => {
    const { app, viewerCookie } = await createViewer();
    const casesResponse = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-cases",
    );
    const items = (await casesResponse.json()).items as {
      citation: { documentId: string };
    }[];
    const documentId = items[0].citation.documentId;
    const response = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?document=${documentId}`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).total).toBe(
      items.filter((item) => item.citation.documentId === documentId).length,
    );
  });

  it("paginates visible cases with exact limit, offset, and total", async () => {
    const { app, viewerCookie } = await createViewer();
    const allResponse = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-cases",
    );
    const all = (await allResponse.json()).items as { situation: string }[];
    const response = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-cases?limit=1&offset=1",
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      total: viewableCases.length,
      items: [{ situation: all[1]?.situation }],
    });
  });

  it("lists a recorded judgment with organization, date and axis for viewers", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "visibility-recorder@example.com",
      permissions: ["consult", "recordJudgment", "viewJudgmentCases"],
      viewableOrganizationNames: [viewableOrganization],
      organizationNames: [viewableOrganization],
    });
    const organizations = await call(
      app,
      adminCookie,
      "GET",
      "/api/organizations",
    );
    const organizationId = (await organizations.json()).items.find(
      (item: { name: string }) => item.name === viewableOrganization,
    ).id;
    const consultation = await call(
      app,
      recorderCookie,
      "POST",
      "/api/consultations",
      {
        situation: "可視な記録の状況",
      },
    );
    const consultationId = (await consultation.json()).id;
    const recorded = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${consultationId}/judgment`,
      {
        decision: "可視な判断",
        reason: "可視な理由",
        organizationId,
        criterionIds: [],
        newCriterionNames: ["可視な軸"],
      },
    );
    expect(recorded.status).toBe(200);
    const caseId = (await recorded.json()).recordedJudgment.judgmentCaseId;
    const viewerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "visibility-viewer@example.com",
      permissions: ["viewJudgmentCases", "viewJudgmentCriteria"],
      viewableOrganizationNames: [viewableOrganization],
      organizationNames: [],
    });
    const list = await call(app, viewerCookie, "GET", "/api/judgment-cases");
    expect((await list.json()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: caseId,
          decision: "可視な判断",
          decidedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
          deciders: [
            expect.objectContaining({ organizationName: viewableOrganization }),
          ],
          criteria: ["可視な軸"],
        }),
      ]),
    );
    const detail = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases/${caseId}`,
    );
    expect(await detail.json()).toMatchObject({
      id: caseId,
      decidedOn: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      deciders: [
        expect.objectContaining({ organizationName: viewableOrganization }),
      ],
      criteria: ["可視な軸"],
    });
    const criteria = await call(
      app,
      viewerCookie,
      "GET",
      "/api/judgment-criteria",
    );
    const criteriaBody = await criteria.json();
    expect(criteriaBody.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "可視な軸",
          judgmentCaseCount: expect.any(Number),
        }),
      ]),
    );
    const criterionId = criteriaBody.items.find(
      (item: { name: string }) => item.name === "可視な軸",
    ).id;
    const filtered = await call(
      app,
      viewerCookie,
      "GET",
      `/api/judgment-cases?organization=${organizationId}&criterion=${criterionId}`,
    );
    expect(
      (await filtered.json()).items.map((item: { id: string }) => item.id),
    ).toContain(caseId);
    const hiddenViewerCookie = await createUserWithPermissions(
      app,
      adminCookie,
      {
        email: "visibility-hidden@example.com",
        permissions: ["viewJudgmentCases", "viewJudgmentCriteria"],
        viewableOrganizationNames: [otherOrganization],
        organizationNames: [],
      },
    );
    await expect(
      (
        await call(app, hiddenViewerCookie, "GET", "/api/judgment-cases")
      ).json(),
    ).resolves.not.toMatchObject({
      items: expect.arrayContaining([expect.objectContaining({ id: caseId })]),
    });
    expect(
      (
        await call(
          app,
          hiddenViewerCookie,
          "GET",
          `/api/judgment-cases/${caseId}`,
        )
      ).status,
    ).toBe(404);
  });

  it("does not return a recorded judgment to a user in another tenant", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "tenant-a-recorder@example.com",
      permissions: ["consult", "recordJudgment"],
      viewableOrganizationNames: [viewableOrganization],
      organizationNames: [viewableOrganization],
    });
    const organizations = await call(
      app,
      adminCookie,
      "GET",
      "/api/organizations",
    );
    const organizationId = (await organizations.json()).items.find(
      (item: { name: string }) => item.name === viewableOrganization,
    ).id;
    const consultation = await call(
      app,
      recorderCookie,
      "POST",
      "/api/consultations",
      {
        situation: "テナント分離の記録",
      },
    );
    const consultationId = (await consultation.json()).id;
    const recorded = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${consultationId}/judgment`,
      {
        decision: "テナントAの判断",
        reason: "テナントAの理由",
        organizationId,
        criterionIds: [],
        newCriterionNames: ["テナントAの軸"],
      },
    );
    const caseId = (await recorded.json()).recordedJudgment.judgmentCaseId;
    const tenant = await call(app, adminCookie, "POST", "/api/tenants", {
      name: "テナントB分離確認",
      ownerEmail: "tenant-b-owner@example.com",
      ownerName: "テナントB所有者",
      ownerPassword: "tenant-b-owner-password",
    });
    expect(tenant.status).toBe(201);
    const tenantBCookie = await loginAs(
      app,
      "tenant-b-owner@example.com",
      "tenant-b-owner-password",
    );
    await expect(
      (await call(app, tenantBCookie, "GET", "/api/judgment-cases")).json(),
    ).resolves.toMatchObject({
      total: 0,
      items: [],
    });
    expect(
      (await call(app, tenantBCookie, "GET", `/api/judgment-cases/${caseId}`))
        .status,
    ).toBe(404);
  });
});
