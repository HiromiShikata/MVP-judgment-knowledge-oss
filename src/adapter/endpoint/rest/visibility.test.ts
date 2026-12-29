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
});
