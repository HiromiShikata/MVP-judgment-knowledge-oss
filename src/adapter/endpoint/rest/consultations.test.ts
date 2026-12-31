import { describe, expect, it, vi } from "vitest";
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

const organizationIdOf = async (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
  name: string,
) => {
  const response = await call(app, cookie, "GET", "/api/organizations");
  const organizations = (await response.json()) as {
    items: { id: string; name: string }[];
  };
  return organizations.items.find((organization) => organization.name === name)
    ?.id as string;
};

const judgmentPayload = (
  organizationId: string,
  decision: string,
  reason: string,
  newCriterionNames: string[] = ["記録軸"],
) => ({
  decision,
  reason,
  organizationId,
  criterionIds: [],
  newCriterionNames,
});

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
        return input.candidates.map((candidate) => ({
          id: candidate.id,
          similarity: "同じ判断軸",
        }));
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

  it("passes judgment criteria names and source quotes and preserves ranked similarity", async () => {
    let captured: {
      candidates: { criteria?: string[]; quote?: string }[];
    } | null = null;
    const consultationMatching = {
      rankJudgmentCases: async (input: unknown) => {
        captured = input as {
          candidates: { criteria?: string[]; quote?: string }[];
        };
        return [
          {
            id: (captured.candidates[0] as { id: string }).id,
            similarity: "同じ判断軸",
          },
        ];
      },
    };
    const fixture = await createApiFixture({
      consultationMatching: consultationMatching as never,
    });
    const cookie = await loginAs(
      fixture.app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      "/api/consultations",
      {
        situation: "判断軸と引用を渡す相談",
      },
    );
    expect(response.status).toBe(201);
    expect(captured?.candidates[0]?.criteria?.length).toBeGreaterThan(0);
    expect(captured?.candidates[0]?.quote).toBeTruthy();
    const body = await response.json();
    expect(body.judgmentCases[0].similarity).toBe("同じ判断軸");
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
        return input.candidates.map((candidate) => ({
          id: candidate.id,
          similarity: "同じ判断軸",
        }));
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
          { id: "unknown-case-id", similarity: "不明" },
          { id: input.candidates[1].id, similarity: "近い" },
          { id: input.candidates[0].id, similarity: "近い" },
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
    const organizationId = await organizationIdOf(
      app,
      userCookie,
      secondaryOrganization,
    );
    const first = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationId, "記録判断", "記録理由"),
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
      judgmentPayload(organizationId, "更新判断", "更新理由", ["更新軸"]),
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.recordedJudgment.judgmentCaseId).toBe(
      firstBody.recordedJudgment.judgmentCaseId,
    );
    expect(secondBody.recordedJudgment).toMatchObject({
      decision: "更新判断",
      reason: "更新理由",
      organizationId,
      criteria: ["更新軸"],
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
      criteria: ["更新軸"],
      citation: null,
    });
  });

  it("replaces the organization of a re-recorded judgment with the newly chosen organization", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "organization-rerecorder@example.com",
      viewable: [primaryOrganization, secondaryOrganization],
      organizations: [primaryOrganization, secondaryOrganization],
    });
    const organizationAId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const organizationBId = await organizationIdOf(
      app,
      userCookie,
      secondaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      userCookie,
      "組織を変更して再記録する相談",
    );
    const first = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationAId, "最初の組織の判断", "最初の組織の理由"),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const firstCaseList = await call(
      app,
      userCookie,
      "GET",
      "/api/judgment-cases",
    );
    const firstCaseListBody = await firstCaseList.json();
    const second = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(
        organizationBId,
        "二番目の組織の判断",
        "二番目の組織の理由",
      ),
    );
    expect(second.status).toBe(200);

    const detail = await call(
      app,
      userCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.recordedJudgment).toMatchObject({
      organizationId: organizationBId,
      decision: "二番目の組織の判断",
    });
    const caseDetail = await call(
      app,
      userCookie,
      "GET",
      `/api/judgment-cases/${firstBody.recordedJudgment.judgmentCaseId}`,
    );
    expect(caseDetail.status).toBe(200);
    const caseDetailBody = await caseDetail.json();
    expect(caseDetailBody.deciders).toHaveLength(1);
    expect(caseDetailBody.deciders[0].organizationName).toBe(
      secondaryOrganization,
    );

    const secondCaseList = await call(
      app,
      userCookie,
      "GET",
      "/api/judgment-cases",
    );
    const secondCaseListBody = await secondCaseList.json();
    expect(secondCaseListBody.total).toBe(firstCaseListBody.total);
  });

  it("updates the same judgment case when another member of the organization re-records it", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const askerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "multi-organization-asker@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization, secondaryOrganization],
    });
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "secondary-organization-recorder@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const organizationBId = await organizationIdOf(
      app,
      recorderCookie,
      secondaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      askerCookie,
      "別メンバーが再記録する相談",
      organizationBId,
    );
    const first = await call(
      app,
      askerCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationBId, "最初の判断", "最初の理由", [
        "最初の軸",
      ]),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const firstJudgmentCaseId = firstBody.recordedJudgment.judgmentCaseId;
    const firstCaseList = await call(
      app,
      askerCookie,
      "GET",
      "/api/judgment-cases",
    );
    const firstCaseListBody = await firstCaseList.json();
    const second = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationBId, "別メンバーの判断", "別メンバーの理由", [
        "別メンバーの軸",
      ]),
    );
    expect(second.status).toBe(200);
    const secondBody = await second.json();
    expect(secondBody.recordedJudgment.judgmentCaseId).toBe(
      firstJudgmentCaseId,
    );
    expect(secondBody.recordedJudgment).toMatchObject({
      decision: "別メンバーの判断",
      reason: "別メンバーの理由",
      organizationId: organizationBId,
      criteria: ["別メンバーの軸"],
    });
    const secondCaseList = await call(
      app,
      askerCookie,
      "GET",
      "/api/judgment-cases",
    );
    const secondCaseListBody = await secondCaseList.json();
    expect(secondCaseListBody.total).toBe(firstCaseListBody.total);
  });

  it("accepts a request that names the same new axis twice", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const askerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "duplicate-axis-asker@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [primaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const organizationAId = await organizationIdOf(
      app,
      askerCookie,
      primaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      askerCookie,
      "同じ新しい判断軸を二度指定する相談",
      organizationAId,
    );
    const response = await call(
      app,
      askerCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationAId, "重複軸の判断", "重複軸の理由", [
        "重複軸",
        "重複軸",
      ]),
    );
    expect(response.status).toBe(200);
  });

  it("hides and rejects an axis used only by an organization the recorder cannot view", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "axis-hidden-recorder@example.com",
      permissions: [...consultationPermissions, "viewJudgmentCriteria"],
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const viewerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "axis-hidden-viewer@example.com",
      permissions: [...consultationPermissions, "viewJudgmentCriteria"],
      viewableOrganizationNames: [primaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const organizationBId = await organizationIdOf(
      app,
      recorderCookie,
      secondaryOrganization,
    );
    const organizationAId = await organizationIdOf(
      app,
      viewerCookie,
      primaryOrganization,
    );
    const recorderConsultation = await createConsultation(
      app,
      recorderCookie,
      "組織Bだけの判断軸の相談",
      organizationBId,
    );
    const recorded = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${recorderConsultation.id}/judgment`,
      judgmentPayload(organizationBId, "組織Bの判断", "組織Bの理由", [
        "組織B専用軸",
      ]),
    );
    expect(recorded.status).toBe(200);
    const recorderList = await (
      await call(app, recorderCookie, "GET", "/api/judgment-criteria")
    ).json();
    const axisB = recorderList.items.find(
      (item: { name: string }) => item.name === "組織B専用軸",
    );
    expect(axisB).toBeDefined();
    const viewerList = await (
      await call(app, viewerCookie, "GET", "/api/judgment-criteria")
    ).json();
    expect(
      viewerList.items.some(
        (item: { name: string }) => item.name === "組織B専用軸",
      ),
    ).toBe(false);
    const viewerConsultation = await createConsultation(
      app,
      viewerCookie,
      "組織Aの相談",
      organizationAId,
    );
    const byId = await call(
      app,
      viewerCookie,
      "PUT",
      `/api/consultations/${viewerConsultation.id}/judgment`,
      {
        ...judgmentPayload(organizationAId, "組織Aの判断", "組織Aの理由", []),
        criterionIds: [axisB.id],
      },
    );
    expect(byId.status).toBe(403);
    const byName = await call(
      app,
      viewerCookie,
      "PUT",
      `/api/consultations/${viewerConsultation.id}/judgment`,
      judgmentPayload(organizationAId, "組織Aの判断", "組織Aの理由", [
        "組織B専用軸",
      ]),
    );
    expect(byName.status).toBe(409);
  });

  it("rejects re-recording a judgment whose organization the recorder cannot view", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const askerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "hidden-judgment-asker@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization, secondaryOrganization],
    });
    const recorderCookie = await createUserWithPermissions(app, adminCookie, {
      email: "hidden-judgment-recorder@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const organizationAId = await organizationIdOf(
      app,
      askerCookie,
      primaryOrganization,
    );
    const organizationBId = await organizationIdOf(
      app,
      recorderCookie,
      secondaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      askerCookie,
      "見えない組織の判断を書き換える相談",
      organizationBId,
    );
    const first = await call(
      app,
      askerCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationAId, "組織Aの判断", "組織Aの理由", [
        "組織Aの軸",
      ]),
    );
    expect(first.status).toBe(200);
    const second = await call(
      app,
      recorderCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationBId, "組織Bの判断", "組織Bの理由", [
        "組織Bの軸",
      ]),
    );
    expect(second.status).toBe(403);
    const detail = await call(
      app,
      askerCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect((await detail.json()).recordedJudgment).toMatchObject({
      decision: "組織Aの判断",
      organizationId: organizationAId,
    });
  });

  it("hides a recorded judgment from a viewer who cannot view its organization", async () => {
    const { app } = await createApiFixture();
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const askerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "detail-hidden-asker@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [primaryOrganization, secondaryOrganization],
      organizationNames: [primaryOrganization, secondaryOrganization],
    });
    const viewerCookie = await createUserWithPermissions(app, adminCookie, {
      email: "detail-hidden-viewer@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [secondaryOrganization],
      organizationNames: [secondaryOrganization],
    });
    const organizationAId = await organizationIdOf(
      app,
      askerCookie,
      primaryOrganization,
    );
    const organizationBId = await organizationIdOf(
      app,
      viewerCookie,
      secondaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      askerCookie,
      "組織の判断が見えない閲覧者の相談",
      organizationBId,
    );
    const recorded = await call(
      app,
      askerCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationAId, "組織Aだけの判断", "組織Aだけの理由", [
        "組織Aだけの軸",
      ]),
    );
    expect(recorded.status).toBe(200);
    const detail = await call(
      app,
      viewerCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(detail.status).toBe(200);
    const body = await detail.json();
    expect(body.recordedJudgment).toBeNull();
    expect(JSON.stringify(body)).not.toContain(primaryOrganization);
  });

  it("rejects re-recording a consultation for a viewable organization without membership", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "rerecord-membership@example.com",
      viewable: [primaryOrganization, secondaryOrganization],
      organizations: [primaryOrganization],
    });
    const organizationAId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const organizationBId = await organizationIdOf(
      app,
      userCookie,
      secondaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      userCookie,
      "再記録の所属確認",
    );
    const first = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationAId, "最初の判断", "最初の理由"),
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const second = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationBId, "不正な再記録", "不正な理由"),
    );
    expect(second.status).toBe(403);
    const detail = await call(
      app,
      userCookie,
      "GET",
      `/api/consultations/${consultation.id}`,
    );
    expect(detail.status).toBe(200);
    const detailBody = await detail.json();
    expect(detailBody.recordedJudgment.organizationId).toBe(
      firstBody.recordedJudgment.organizationId,
    );
    expect(detailBody.recordedJudgment.organizationId).toBe(organizationAId);
  });

  it("returns the recorded judgment fields from consultation detail", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
    try {
      const { app, userCookie } = await createConsultationUser({
        email: "recorded-detail-fields@example.com",
        viewable: [primaryOrganization],
        organizations: [primaryOrganization],
      });
      const organizationId = await organizationIdOf(
        app,
        userCookie,
        primaryOrganization,
      );
      const adminCookie = await loginAs(
        app,
        "admin@example.com",
        "correct-password-123",
      );
      const criteriaResponse = await call(
        app,
        adminCookie,
        "GET",
        "/api/judgment-criteria",
      );
      const visibleCriterion = (await criteriaResponse.json()).items.find(
        (criterion: { organizationNames: string[] }) =>
          criterion.organizationNames.includes(primaryOrganization),
      ) as { id: string };
      const consultation = await createConsultation(
        app,
        userCookie,
        "記録判断の詳細を読む相談",
      );
      const response = await call(
        app,
        userCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        {
          ...judgmentPayload(organizationId, "詳細判断", "詳細理由", [
            "新しい詳細軸",
          ]),
          criterionIds: [visibleCriterion.id],
        },
      );
      expect(response.status).toBe(200);
      const putBody = await response.json();
      const detail = await call(
        app,
        userCookie,
        "GET",
        `/api/consultations/${consultation.id}`,
      );
      expect(detail.status).toBe(200);
      const detailBody = await detail.json();
      expect(detailBody.recordedJudgment).toEqual(putBody.recordedJudgment);
    } finally {
      vi.useRealTimers();
    }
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
    const historyOrganizationId = await organizationIdOf(
      app,
      userCookie,
      secondaryOrganization,
    );
    await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${recorded.id}/judgment`,
      judgmentPayload(historyOrganizationId, "判断済み", "理由済み"),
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
      judgmentPayload(
        "not-viewable-organization",
        "無断の判断",
        "範囲外の理由",
      ),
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
      judgmentPayload(
        await organizationIdOf(app, userCookie, primaryOrganization),
        "形状判断",
        "形状理由",
      ),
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
        input.candidates.map((candidate) => ({
          id: candidate.id,
          similarity: "同じ判断軸",
        })),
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
      judgmentPayload(
        await organizationIdOf(app, viewerCookie, primaryOrganization),
        "可視範囲内の判断",
        "可視範囲内の理由",
      ),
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

  it("records organization, JST date, axes and the single recording decider", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T15:00:00Z"));
    try {
      const { app, userCookie } = await createConsultationUser({
        email: "record-fields@example.com",
        viewable: [primaryOrganization],
        organizations: [primaryOrganization],
      });
      const organizationId = await organizationIdOf(
        app,
        userCookie,
        primaryOrganization,
      );
      const consultation = await createConsultation(
        app,
        userCookie,
        "組織日付軸を記録する相談",
      );
      const response = await call(
        app,
        userCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        judgmentPayload(organizationId, "新しい判断", "新しい理由", [
          "新しい軸",
        ]),
      );
      expect(response.status).toBe(200);
      expect((await response.json()).recordedJudgment).toMatchObject({
        decision: "新しい判断",
        reason: "新しい理由",
        organizationId,
        decidedOn: "2026-12-31",
        criteria: ["新しい軸"],
        deciders: [
          {
            name: "利用者-record-fields@example.com",
            organizationName: primaryOrganization,
          },
        ],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["no membership", [], [primaryOrganization], primaryOrganization, 403],
    [
      "organization is not a member",
      [secondaryOrganization],
      [primaryOrganization],
      primaryOrganization,
      403,
    ],
    [
      "organization is not viewable",
      [primaryOrganization],
      [secondaryOrganization],
      secondaryOrganization,
      403,
    ],
  ])(
    "rejects judgment recording when the requested organization is not permitted",
    async (_name, memberships, viewable, requestedOrganization, status) => {
      const { app, userCookie } = await createConsultationUser({
        email: `organization-denied-${String(status)}-${String(requestedOrganization)}@example.com`,
        viewable,
        organizations: memberships,
      });
      const requestedOrganizationId = await organizationIdOf(
        app,
        userCookie,
        requestedOrganization,
      );
      const consultation = await createConsultation(
        app,
        userCookie,
        `組織権限拒否 ${requestedOrganization}`,
      );
      const response = await call(
        app,
        userCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        judgmentPayload(requestedOrganizationId, "拒否される判断", "理由"),
      );
      expect(response.status).toBe(status);
    },
  );

  it.each([{}, { decision: "判断だけ" }, { decision: "判断", reason: "理由" }])(
    "rejects every judgment body for a user with no membership: %s",
    async (body) => {
      const { app, userCookie } = await createConsultationUser({
        email: `no-membership-body-${JSON.stringify(body)}@example.com`,
        viewable: [primaryOrganization],
        organizations: [],
      });
      const organizationId = await organizationIdOf(
        app,
        userCookie,
        primaryOrganization,
      );
      const consultation = await createConsultation(
        app,
        userCookie,
        `所属なしの本文 ${JSON.stringify(body)}`,
      );
      const response = await call(
        app,
        userCookie,
        "PUT",
        `/api/consultations/${consultation.id}/judgment`,
        { ...body, organizationId },
      );
      expect(response.status).toBe(403);
    },
  );

  const rejectJudgmentAxes = async (
    newCriterionNames: string[],
    status: number,
    caseName: string,
  ) => {
    const { app, userCookie } = await createConsultationUser({
      email: `axis-validation-${caseName}@example.com`,
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const organizationId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      userCookie,
      `軸入力検証 ${caseName}`,
    );
    const response = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(
        organizationId,
        "軸入力判断",
        "軸入力理由",
        newCriterionNames,
      ),
    );
    expect(response.status).toBe(status);
  };

  it("rejects blank judgment axes with HTTP 400", async () => {
    await rejectJudgmentAxes(["   "], 400, "blank");
  });

  it("rejects too long judgment axes with HTTP 400", async () => {
    await rejectJudgmentAxes(["a".repeat(51)], 400, "too-long");
  });

  it("rejects empty selection judgment axes with HTTP 400", async () => {
    await rejectJudgmentAxes([], 400, "empty-selection");
  });

  it("rejects a criterion identifier the recorder cannot view", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "criterion-id-denied@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const criteria = await call(
      app,
      adminCookie,
      "GET",
      "/api/judgment-criteria",
    );
    const hidden = (await criteria.json()).items.find(
      (criterion: { organizationNames: string[] }) =>
        criterion.organizationNames.includes(secondaryOrganization),
    );
    const organizationId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      userCookie,
      "非表示の判断軸を使う相談",
    );
    const response = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      {
        ...judgmentPayload(organizationId, "拒否される軸判断", "理由", []),
        criterionIds: [hidden.id],
      },
    );
    expect(response.status).toBe(403);
  });

  it("rejects a new axis name that already exists but is not viewable", async () => {
    const { app, userCookie } = await createConsultationUser({
      email: "criterion-name-conflict@example.com",
      viewable: [primaryOrganization],
      organizations: [primaryOrganization],
    });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const criteria = await call(
      app,
      adminCookie,
      "GET",
      "/api/judgment-criteria",
    );
    const hidden = (await criteria.json()).items.find(
      (criterion: { organizationNames: string[] }) =>
        criterion.organizationNames.includes(secondaryOrganization),
    );
    const organizationId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const consultation = await createConsultation(
      app,
      userCookie,
      "既存非表示軸名の相談",
    );
    const response = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${consultation.id}/judgment`,
      judgmentPayload(organizationId, "競合軸判断", "理由", [hidden.name]),
    );
    expect(response.status).toBe(409);
  });

  it("passes a newly recorded judgment to similarity matching", async () => {
    let candidates: { id: string; situation: string }[] = [];
    const consultationMatching = {
      rankJudgmentCases: async (input: {
        candidates: { id: string; situation: string }[];
        limit: number;
      }) => {
        candidates = input.candidates;
        return input.candidates.map((candidate) => ({
          id: candidate.id,
          similarity: "同じ判断軸",
        }));
      },
    };
    const { app } = await createApiFixture({ consultationMatching });
    const adminCookie = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const userCookie = await createUserWithPermissions(app, adminCookie, {
      email: "matching-recorder@example.com",
      permissions: consultationPermissions,
      viewableOrganizationNames: [primaryOrganization],
      organizationNames: [primaryOrganization],
    });
    const organizationId = await organizationIdOf(
      app,
      userCookie,
      primaryOrganization,
    );
    const recorded = await createConsultation(
      app,
      userCookie,
      "後続相談に候補として出る記録",
    );
    const recordedResponse = await call(
      app,
      userCookie,
      "PUT",
      `/api/consultations/${recorded.id}/judgment`,
      judgmentPayload(organizationId, "候補になる判断", "候補になる理由"),
    );
    expect(recordedResponse.status).toBe(200);
    const later = await createConsultation(app, userCookie, "後続相談");
    expect(candidates.map((candidate) => candidate.situation)).toContain(
      recorded.situation,
    );
    expect(later.judgmentCases).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ situation: recorded.situation }),
      ]),
    );
  });
});
