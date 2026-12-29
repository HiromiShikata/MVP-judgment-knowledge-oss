import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  createUserWithPermissions,
  loginAs,
  seedJudgmentCases,
} from "./testSupport/apiFixture.js";

const primaryOrganization = "eslint-plugin-no-new-date";
const secondaryOrganization = "gh-project-issue-opener-app";
const situationsOf = (organization: string) =>
  seedJudgmentCases
    .filter((item) => item.organization === organization)
    .map((item) => item.situation)
    .sort();

const consultationPermissions = [
  "consult",
  "recordJudgment",
  "viewJudgmentCases",
];

const createConsultationUser = async (options: {
  email: string;
  viewable: string[];
  organizations: string[];
}) => {
  const { app } = await createApiFixture();
  const adminCookie = await loginAs(
    app,
    "admin@example.com",
    "correct-password-123",
  );
  const userCookie = await createUserWithPermissions(app, adminCookie, {
    email: options.email,
    permissions: consultationPermissions,
    viewableOrganizationNames: options.viewable,
    organizationNames: options.organizations,
  });
  return { app, userCookie };
};

const createConsultation = async (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
  situation: string,
  organizationId?: string,
) => {
  const response = await call(app, cookie, "POST", "/api/consultations", {
    situation,
    ...(organizationId === undefined ? {} : { organizationId }),
  });
  expect(response.status).toBe(201);
  return (await response.json()) as {
    id: string;
    judgmentCases: { id: string; situation: string }[];
  };
};

describe("consultations REST API", () => {
  it("returns 503 when consultation matching is not configured", async () => {
    const { app } = await createApiFixture({ consultationMatching: null });
    const cookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(app, cookie, "POST", "/api/consultations", {
      situation: "マッチャー未設定の相談",
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Service Unavailable" });
  });

  it("passes only visible candidates to the matching port", async () => {
    let matchingInput: {
      candidates: { id: string; situation: string }[];
      limit: number;
    } | null = null;
    const consultationMatching = {
      rankJudgmentCases: async (input: {
        situation: string;
        candidates: {
          id: string;
          situation: string;
          decision: string;
          reason: string;
        }[];
        limit: number;
      }) => {
        matchingInput = input;
        return input.candidates.map((candidate) => candidate.id);
      },
    };
    const { app } = await createApiFixture({ consultationMatching });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const cookie = await createUserWithPermissions(app, adminCookie, {
      email: "visible-consult@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [primaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const response = await call(app, cookie, "POST", "/api/consultations", {
      situation: "異常値に似た相談",
    });
    expect(response.status).toBe(201);
    expect(matchingInput?.limit).toBe(5);
    expect(
      matchingInput?.candidates.map((candidate) => candidate.situation).sort(),
    ).toEqual(situationsOf(primaryOrganization));
  });

  it("narrows matching candidates by organizationId", async () => {
    let candidateSituations: string[] = [];
    const consultationMatching = {
      rankJudgmentCases: async (input: {
        candidates: { id: string; situation: string }[];
      }) => {
        candidateSituations = input.candidates.map(
          (candidate) => candidate.situation,
        );
        return input.candidates.map((candidate) => candidate.id);
      },
    };
    const { app } = await createApiFixture({ consultationMatching });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const cookie = await createUserWithPermissions(app, adminCookie, {
      email: "organization-consult@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const organizations = await call(app, cookie, "GET", "/api/organizations");
    const qualityId = (await organizations.json()).items.find(
      (organization: { name: string }) =>
        organization.name === secondaryOrganization,
    ).id;
    const consultation = await call(app, cookie, "POST", "/api/consultations", {
      situation: "品質差異に似た相談",
      organizationId: qualityId,
    });
    expect(consultation.status).toBe(201);
    expect([...candidateSituations].sort()).toEqual(
      situationsOf(secondaryOrganization),
    );
  });

  it("returns matching cases in port order, ignores unknown ids, and caps results at five", async () => {
    let rankedCandidates: { id: string; situation: string }[] = [];
    const consultationMatching = {
      rankJudgmentCases: async (input: {
        candidates: { id: string; situation: string }[];
      }) => {
        rankedCandidates = input.candidates;
        return [
          "unknown-case-id",
          input.candidates[1].id,
          input.candidates[0].id,
        ];
      },
    };
    const { app } = await createApiFixture({ consultationMatching });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const cookie = await createUserWithPermissions(app, adminCookie, {
      email: "ordered-consult@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const consultation = await createConsultation(
      app,
      cookie,
      "順序を確認する相談",
    );
    expect(consultation.judgmentCases.map((item) => item.situation)).toEqual([
      rankedCandidates[1]?.situation,
      rankedCandidates[0]?.situation,
    ]);
    expect(consultation.judgmentCases.length).toBeLessThanOrEqual(5);
  });

  it.each([
    ["", 400],
    ["a".repeat(2001), 400],
    [null, 400],
  ])("validates consultation situation %s", async (situation, status) => {
    const { app, userCookie } = await createConsultationUser({
      email: `validation-${status}-${String(situation).length}@example.com`,
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const response = await call(app, userCookie, "POST", "/api/consultations", {
      situation,
    });
    expect(response.status).toBe(status);
  });

  it.each([
    {},
    { decision: null, reason: "理由" },
    { decision: 123, reason: "理由" },
    { decision: " \t", reason: "理由" },
    { decision: "判断" },
    { decision: "判断", reason: null },
    { decision: "判断", reason: 123 },
    { decision: "判断", reason: " \t" },
  ])(
    "rejects an invalid judgment payload without recording it: %s",
    async (body) => {
      const { app, userCookie } = await createConsultationUser({
        email: `invalid-judgment-${JSON.stringify(body)}@example.com`,
        viewable: [primaryOrganization],
        organizations: [primaryOrganization],
      });
      const consultation = await createConsultation(
        app,
        userCookie,
        "未記録の判断入力",
      );
      const response = await call(
        app,
        userCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        body,
      );

      expect(response.status).toBe(400);
      const detail = await call(
        app,
        userCookie,
        "GET",
        `/api/consultations/${consultation.id}`,
      );
      expect((await detail.json()).recordedJudgment).toBeNull();
    },
  );

  it("creates one judgment case, updates it on repeat, and exposes it in the case list", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "recorder@example.com",
      viewable: [primaryOrganization, secondaryOrganization],
      organizations: [secondaryOrganization],
    });
    const consultation = await createConsultation(
      app,
      userCookie,
      "記録対象の状況",
    );
    const first = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      {
        decision: "記録判断",
        reason: "記録理由",
      },
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    expect(firstBody.recordedJudgment).toMatchObject({
      decision: "記録判断",
      reason: "記録理由",
    });
    expect(firstBody.recordedJudgment.judgmentCaseId).toBeTruthy();
    const second = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      {
        decision: "更新判断",
        reason: "更新理由",
      },
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.recordedJudgment.judgmentCaseId).toBe(
      firstBody.recordedJudgment.judgmentCaseId,
    );
    expect(secondBody.recordedJudgment).toMatchObject({
      decision: "更新判断",
      reason: "更新理由",
    });
    const cases = await call(
      app,
      userCookie,
      "GET",
      "/api/judgment-cases?q=記録対象",
    );
    const caseItems = (await cases.json()).items;
    expect(caseItems).toHaveLength(1);
    expect(caseItems[0]).toMatchObject({
      situation: "記録対象の状況",
      decision: "更新判断",
      reason: "更新理由",
      deciders: [
        {
          name: "利用者-recorder@example.com",
          organizationName: secondaryOrganization,
        },
      ],
      criteria: [],
      citation: null,
    });
  });

  it("supports mine and organization history scopes, status filters, and q", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "history@example.com",
      viewable: [primaryOrganization, secondaryOrganization],
      organizations: [secondaryOrganization],
    });
    const recorded = await createConsultation(
      app,
      userCookie,
      "履歴の記録済み相談",
    );
    await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${recorded.id}/judgment`,
      {
        decision: "判断済み",
        reason: "理由済み",
      },
    );
    await createConsultation(app, userCookie, "履歴の未記録相談");
    const recordedResponse = await call(
      app,
      userCookie,
      "GET",
      "/api/consultations?scope=mine&status=recorded&q=記録済み",
    );
    expect((await recordedResponse.json()).items).toMatchObject([
      { situation: "履歴の記録済み相談", recorded: true },
    ]);
    const unrecordedResponse = await call(
      app,
      userCookie,
      "GET",
      "/api/consultations?scope=mine&status=unrecorded&q=未記録",
    );
    expect((await unrecordedResponse.json()).items).toMatchObject([
      { situation: "履歴の未記録相談", recorded: false },
    ]);
    const organizationResponse = await call(
      app,
      userCookie,
      "GET",
      "/api/consultations?scope=organization",
    );
    expect(
      (await organizationResponse.json()).items.map(
        (item: { situation: string }) => item.situation,
      ),
    ).toEqual(["履歴の未記録相談", "履歴の記録済み相談"]);
  });

  it("gets a consultation by id with its recorded judgment", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "detail@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const created = await createConsultation(app, userCookie, "詳細表示の相談");
    const response = await call(
      app,
      userCookie,
      "GET",
      `/api/consultations/${created.id}`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: created.id,
      situation: "詳細表示の相談",
      askedBy: { name: "利用者-detail@example.com" },
      recordedJudgment: null,
    });
  });

  it("hides another user's consultation when the asker is outside the user's organization visibility", async () => {
    const { app, userCookie: askerCookie } = await createConsultationUser({
      email: "other-asker@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const consultation = await createConsultation(
      app,
      askerCookie,
      "他人の相談",
    );
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const otherCookie = await createUserWithPermissions(app, adminCookie, {
      email: "other-viewer@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const detail = await call(
      app,
      otherCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(detail.status).toBe(404);
    const mine = await call(
      app,
      otherCookie,
      "GET",
      "/api/consultations?scope=mine",
    );
    expect((await mine.json()).items).toEqual([]);
  });

  it.each([
    {
      askerOrganization: primaryOrganization,
      viewerMembership: secondaryOrganization,
      viewerVisibility: primaryOrganization,
      expectedDetailStatus: 200,
    },
    {
      askerOrganization: primaryOrganization,
      viewerMembership: primaryOrganization,
      viewerVisibility: secondaryOrganization,
      expectedDetailStatus: 404,
    },
  ])(
    "uses viewable organizations rather than membership for consultation detail visibility",
    async ({
      askerOrganization,
      viewerMembership,
      viewerVisibility,
      expectedDetailStatus,
    }) => {
      const { app } = await createApiFixture();
      const adminCookie = await loginAs(
        app,
        "admin@example.com",
        "correct-password-123",
      );
      const askerCookie = await createUserWithPermissions(app, adminCookie, {
        email: `asker-${expectedDetailStatus}@example.com`,
        permissions: ["consult"],
        viewableOrganizationNames: [askerOrganization],
        organizationNames: [askerOrganization],
      });
      const consultation = await createConsultation(
        app,
        askerCookie,
        "組織範囲の相談",
      );
      const viewerCookie = await createUserWithPermissions(app, adminCookie, {
        email: `viewer-${expectedDetailStatus}@example.com`,
        permissions: ["consult"],
        viewableOrganizationNames: [viewerVisibility],
        organizationNames: [viewerMembership],
      });
      const response = await call(
        app,
        viewerCookie,
        "GET",
        `/api/consultations/${consultation.id}`,
      );
      expect(response.status).toBe(expectedDetailStatus);
    },
  );

  it("does not let a recorder record a judgment on a consultation outside their viewable organizations", async () => {
    const { app, userCookie: askerCookie } = await createConsultationUser({
      email: "judgment-asker@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const consultation = await createConsultation(
      app,
      askerCookie,
      "記録を許可しない相談",
    );
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "judgment-recorder@example.com",
      permissions: ["recordJudgment"],
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const response = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      { decision: "無断の判断", reason: "範囲外の理由" },
    );
    expect(response.status).toBe(404);
    const detail = await call(
      app,
      askerCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(await detail.json()).toMatchObject({ recordedJudgment: null });
  });

  it("returns the screen consultation item shape with unrecorded items first", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "shape-consultation@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const recorded = await createConsultation(
      app,
      userCookie,
      "記録済みの形状相談",
    );
    await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${recorded.id}/judgment`,
      { decision: "形状判断", reason: "形状理由" },
    );
    await createConsultation(app, userCookie, "未記録の形状相談");
    const response = await call(
      app,
      userCookie,
      "GET",
      "/api/consultations?scope=organization",
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["items", "total"]);
    expect(
      body.items.map((item: { situation: string }) => item.situation),
    ).toEqual(["未記録の形状相談", "記録済みの形状相談"]);
    expect(Object.keys(body.items[0]).sort()).toEqual([
      "askedBy",
      "createdAt",
      "id",
      "recorded",
      "situation",
    ]);
    expect(Object.keys(body.items[0].askedBy).sort()).toEqual(["id", "name"]);
  });

  it("includes the user's own consultation in organization scope and dashboard counts", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "own-consultation@example.com",
      viewable: [secondaryOrganization],
      organizations: [primaryOrganization],
    });
    await createConsultation(app, userCookie, "自分の組織範囲外相談");
    const organization = await call(
      app,
      userCookie,
      "GET",
      "/api/consultations?scope=organization",
    );
    expect((await organization.json()).items).toEqual([
      expect.objectContaining({
        situation: "自分の組織範囲外相談",
        recorded: false,
      }),
    ]);
    const dashboard = await call(app, userCookie, "GET", "/api/dashboard");
    expect((await dashboard.json()).unrecordedConsultationCount).toBe(1);
  });

  it("does not expose judgment cases outside the viewer's viewable organizations in detail or recording responses", async () => {
    const consultationMatching = {
      rankJudgmentCases: async (input: { candidates: { id: string }[] }) =>
        input.candidates.map((candidate) => candidate.id),
    };
    const { app } = await createApiFixture({ consultationMatching });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const askerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "broad-asker@example.com",
      permissions: ["consult"],
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const consultation = await createConsultation(
      app,
      askerCookie,
      "可視範囲を確認する相談",
    );
    const viewerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "narrow-viewer@example.com",
      permissions: ["consult", "recordJudgment"],
      viewableOrganizationNames: [primaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const detail = await call(
      app,
      viewerCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.judgmentCases).not.toContain(null);
    expect(
      detailBody.judgmentCases.every(
        (item: { deciders: { organizationName: string }[] }) =>
          item.deciders.every(
            (decider) => decider.organizationName === primaryOrganization,
          ),
      ),
    ).toBe(true);
    const judgment = await call(
      app,
      viewerCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      { decision: "可視範囲内の判断", reason: "可視範囲内の理由" },
    );
    expect(judgment.status).toBe(200);
    const judgmentBody = await judgment.json();
    expect(judgmentBody.judgmentCases).not.toContain(null);
    expect(
      judgmentBody.judgmentCases.every(
        (item: { deciders: { organizationName: string }[] }) =>
          item.deciders.every(
            (decider) => decider.organizationName === primaryOrganization,
          ),
      ),
    ).toBe(true);
  });
});
