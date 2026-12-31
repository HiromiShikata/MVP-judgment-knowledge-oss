import { describe, expect, it } from "vitest";
import { createApp } from "./createApp.js";
import {
  call,
  createApiFixture as createRawApiFixture,
  createUserWithPermissions,
  loginAs,
  setDocumentExtractionEnabled,
} from "./testSupport/apiFixture.js";

const createApiFixture: typeof createRawApiFixture = async (...args) => {
  const env = await createRawApiFixture(...args);
  await setDocumentExtractionEnabled(env, true);
  return env;
};

const extracted = {
  situation: "抽出状況",
  decision: "抽出判断",
  reason: "抽出理由",
  page: 1,
  quote: "抽出原文の引用",
  criteria: [],
  deciders: [{ name: "抽出者", organization: "抽出専用組織" }],
};

const extractedWithMissingDeciderOrganizations = [
  {
    situation: "判断者が書かれていない状況",
    decision: "判断者なしの判断",
    reason: "判断者なしの理由",
    page: 1,
    quote: "判断者なしの引用",
    criteria: [],
    deciders: [],
  },
  {
    situation: "組織が書かれていない状況",
    decision: "組織なしの判断",
    reason: "組織なしの理由",
    page: 2,
    quote: "組織なしの引用",
    criteria: [],
    deciders: [{ name: "組織なしの判断者", organization: "" }],
  },
  {
    situation: "組織が書かれている状況",
    decision: "組織ありの判断",
    reason: "組織ありの理由",
    page: 3,
    quote: "組織ありの引用",
    criteria: [],
    deciders: [{ name: "組織ありの判断者", organization: "抽出された組織" }],
  },
  {
    situation: "判断者名だけが書かれていない状況",
    decision: "判断者名なしの判断",
    reason: "判断者名なしの理由",
    page: 4,
    quote: "判断者名なしの引用",
    criteria: [],
    deciders: [{ name: "", organization: "判断者名なし組織" }],
  },
];

const createOrganization = async (
  app: Parameters<typeof call>[0],
  adminCookie: string,
  name: string,
) => {
  const response = await call(app, adminCookie, "POST", "/api/organizations", {
    name,
  });
  expect(response.status).toBe(201);
};

const setup = async () => {
  const { app } = await createApiFixture({
    documentExtraction: { extractJudgmentCases: async () => [extracted] },
  });
  const owner = await loginAs(app, "admin@example.com", "correct-password-123");
  const document = (await (
    await call(app, owner, "POST", "/api/documents", {
      title: "抽出資料",
      url: "https://example.test/document.pdf",
    })
  ).json()) as { id: string };
  return { app, owner, document };
};

describe("document extraction", () => {
  it("hides document extraction when the flag is off", async () => {
    const env = await createRawApiFixture();
    await setDocumentExtractionEnabled(env, false);
    const owner = await loginAs(
      env.app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(env.app, owner, "POST", "/api/documents", {
        title: "Flag off",
        url: "https://example.test/off.pdf",
      })
    ).json()) as { id: string };
    const response = await call(
      env.app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
    const session = await call(env.app, owner, "GET", "/api/session");
    expect(session.status).toBe(200);
    expect((await session.json()).features).toEqual({
      documentExtraction: false,
    });
  });

  it("returns 404 for extraction when the flag row is missing", async () => {
    const env = await createRawApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [extracted] },
    });
    await setDocumentExtractionEnabled(env, null);
    const owner = await loginAs(
      env.app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(env.app, owner, "POST", "/api/documents", {
        title: "Flag row missing",
        url: "https://example.test/missing.pdf",
      })
    ).json()) as { id: string };
    const response = await call(
      env.app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Not found" });
  });

  it("returns 404 for document judgment cases when the flag is off", async () => {
    const env = await createRawApiFixture();
    await setDocumentExtractionEnabled(env, false);
    const owner = await loginAs(
      env.app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(env.app, owner, "POST", "/api/documents", {
        title: "Flag off",
        url: "https://example.test/off.pdf",
      })
    ).json()) as { id: string };
    const response = await call(
      env.app,
      owner,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(response.status).toBe(404);
  });

  it("allows extraction when the flag is on", async () => {
    const env = await createRawApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [extracted] },
    });
    await setDocumentExtractionEnabled(env, true);
    const owner = await loginAs(
      env.app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(env.app, owner, "POST", "/api/documents", {
        title: "Flag on",
        url: "https://example.test/on.pdf",
      })
    ).json()) as { id: string };
    const response = await call(
      env.app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "review" });
    const session = await (
      await call(env.app, owner, "GET", "/api/session")
    ).json();
    expect(session.features).toEqual({ documentExtraction: true });
  });

  it("allows the registrant to extract from a second app instance", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [extracted] },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "登録者組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "second-app-registrant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["登録者組織"],
      organizationNames: ["登録者組織"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "別インスタンスの資料",
        url: "https://example.test/second-app.pdf",
      })
    ).json()) as { id: string };
    const secondApp = createApp(dependencies);

    const extraction = await call(
      secondApp,
      registrant,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(extraction.status).toBe(200);
    expect(await extraction.json()).toEqual({ status: "review" });
    const status = await call(
      secondApp,
      registrant,
      "PUT",
      `/api/documents/${document.id}/status`,
      { status: "extracted" },
    );
    expect(status.status).toBe(200);
    expect(
      (
        await dependencies.documentRepository.findDocumentById(
          "tenant-a",
          document.id,
        )
      )?.status,
    ).toBe("extracted");
  });

  it("allows a superadmin registrant without an organization from a second app instance", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [extracted] },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(app, admin, "POST", "/api/documents", {
        title: "管理者の資料",
        url: "https://example.test/superadmin.pdf",
      })
    ).json()) as { id: string };
    const secondApp = createApp(dependencies);

    const extraction = await call(
      secondApp,
      admin,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(extraction.status).toBe(200);
    expect(await extraction.json()).toEqual({ status: "review" });
  });

  it("shows extracted judgment cases to another user in the registrant organization on a second app instance", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => [
          {
            ...extracted,
            deciders: [{ name: "抽出者", organization: "可視組織" }],
          },
        ],
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "可視組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "visibility-second-app-registrant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["可視組織"],
      organizationNames: ["可視組織"],
    });
    const viewer = await createUserWithPermissions(app, admin, {
      email: "visibility-second-app-viewer@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["可視組織"],
      organizationNames: ["可視組織"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "別利用者から見える資料",
        url: "https://example.test/second-app-visibility.pdf",
      })
    ).json()) as { id: string };
    const secondApp = createApp(dependencies);
    expect(
      (
        await call(
          secondApp,
          registrant,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          secondApp,
          registrant,
          "PUT",
          `/api/documents/${document.id}/status`,
          { status: "extracted" },
        )
      ).status,
    ).toBe(200);

    const cases = await call(
      secondApp,
      viewer,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(cases.status).toBe(200);
    expect((await cases.json()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ situation: extracted.situation }),
      ]),
    );
  });

  it("returns review judgments and their quotes for the document", async () => {
    const { app, owner, document } = await setup();
    const response = await call(
      app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "review" });
    const cases = await call(
      app,
      owner,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(cases.status).toBe(200);
    expect((await cases.json()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          situation: extracted.situation,
          citation: expect.objectContaining({ quote: extracted.quote }),
        }),
      ]),
    );
  });

  it("retries a review document with no judgment cases", async () => {
    const { app } = await createApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [] },
    });
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(app, owner, "POST", "/api/documents", {
        title: "判断なし",
        url: "https://example.test/empty.pdf",
      })
    ).json()) as { id: string };
    const path = `/api/documents/${document.id}/extractions`;
    expect((await call(app, owner, "POST", path)).status).toBe(200);
    const retry = await call(app, owner, "POST", path);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ status: "review" });
  });

  it("rejects retry of a review document with judgment cases", async () => {
    const { app, owner, document } = await setup();
    const path = `/api/documents/${document.id}/extractions`;
    expect((await call(app, owner, "POST", path)).status).toBe(200);
    const retry = await call(app, owner, "POST", path);
    expect(retry.status).toBe(409);
  });

  it("rejects retry of a confirmed document", async () => {
    const { app, owner, document } = await setup();
    const path = `/api/documents/${document.id}/extractions`;
    expect((await call(app, owner, "POST", path)).status).toBe(200);
    expect(
      (
        await call(app, owner, "PUT", `/api/documents/${document.id}/status`, {
          status: "extracted",
        })
      ).status,
    ).toBe(200);
    const retry = await call(app, owner, "POST", path);
    expect(retry.status).toBe(409);
  });

  it.each([
    { ageMs: 11 * 60 * 1000, expectedStatus: 200, finalStatus: "review" },
    { ageMs: 1 * 60 * 1000, expectedStatus: 409, finalStatus: "extracting" },
  ])(
    "retries an extraction started $ageMs milliseconds ago with status $expectedStatus",
    async ({ ageMs, expectedStatus, finalStatus }) => {
      const { app, dependencies } = await createApiFixture({
        documentExtraction: { extractJudgmentCases: async () => [extracted] },
      });
      const owner = await loginAs(
        app,
        "admin@example.com",
        "correct-password-123",
      );
      const document = (await (
        await call(app, owner, "POST", "/api/documents", {
          title: "Interrupted extraction",
          url: "https://example.test/interrupted.pdf",
        })
      ).json()) as { id: string };
      expect(
        await dependencies.documentRepository.startDocumentExtraction(
          "tenant-a",
          document.id,
          new Date(Date.now() - ageMs),
        ),
      ).toBe(true);
      const response = await call(
        app,
        owner,
        "POST",
        `/api/documents/${document.id}/extractions`,
      );
      expect(response.status).toBe(expectedStatus);
      const updated = await dependencies.documentRepository.findDocumentById(
        "tenant-a",
        document.id,
      );
      expect(updated?.status).toBe(finalStatus);
    },
  );

  it("reports stale and recent extracting documents in the list", async () => {
    const { app, dependencies } = await createApiFixture();
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const documents = [];
    for (const age of [11, 1]) {
      const response = await call(app, owner, "POST", "/api/documents", {
        title: `Extraction ${age}`,
        url: "https://example.test/document.pdf",
      });
      const document = (await response.json()) as { id: string };
      documents.push(document);
      expect(
        await dependencies.documentRepository.startDocumentExtraction(
          "tenant-a",
          document.id,
          new Date(Date.now() - age * 60 * 1000),
        ),
      ).toBe(true);
    }
    const response = await call(app, owner, "GET", "/api/documents");
    expect(response.status).toBe(200);
    expect((await response.json()).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: documents[0].id, extractionStale: true }),
        expect.objectContaining({
          id: documents[1].id,
          extractionStale: false,
        }),
      ]),
    );
  });

  it("requires document registration permission for document judgments", async () => {
    const { app, owner, document } = await setup();
    const viewer = await createUserWithPermissions(app, owner, {
      email: "unprivileged@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const response = await call(
      app,
      viewer,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(response.status).toBe(403);
  });

  it("allows retry after failure and returns the successful extraction shape", async () => {
    let attempts = 0;
    const { app } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          attempts += 1;
          if (attempts === 1) throw new Error("failed");
          return [extracted];
        },
      },
    });
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(app, owner, "POST", "/api/documents", {
        title: "再試行",
        url: "https://example.test/retry.pdf",
      })
    ).json()) as { id: string };
    const first = await call(
      app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(first.status).toBe(502);
    expect(await first.json()).toMatchObject({ error: "Bad Gateway" });
    const retry = await call(
      app,
      owner,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ status: "review" });
  });

  it("grants the starter organization visibility after a failed save and retry", async () => {
    let extractionCalls = 0;
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          extractionCalls += 1;
          if (extractionCalls > 2) throw new Error("unexpected extraction");
          return [extracted];
        },
      },
    });
    const save = dependencies.judgmentCaseRepository.saveJudgmentCase.bind(
      dependencies.judgmentCaseRepository,
    );
    let saves = 0;
    dependencies.judgmentCaseRepository.saveJudgmentCase = async (judgment) => {
      saves += 1;
      if (saves === 1) throw new Error("judgment save failed");
      return save(judgment);
    };
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const starter = await createUserWithPermissions(app, owner, {
      email: "retry-grant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const document = (await (
      await call(app, owner, "POST", "/api/documents", {
        title: "再試行の組織",
        url: "https://example.test/retry-grant.pdf",
      })
    ).json()) as { id: string };
    const first = await call(
      app,
      starter,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({ error: "Bad Gateway" });
    expect(
      await dependencies.organizationRepository.findOrganizationByName(
        "tenant-a",
        "抽出専用組織",
      ),
    ).not.toBeNull();
    const failedList = await call(app, owner, "GET", "/api/documents");
    expect(
      (await failedList.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("failed");
    const retry = await call(
      app,
      starter,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ status: "review" });
    expect(
      (
        await call(
          app,
          starter,
          "PUT",
          `/api/documents/${document.id}/status`,
          { status: "extracted" },
        )
      ).status,
    ).toBe(200);
    const ownerList = await call(app, owner, "GET", "/api/judgment-cases");
    const judgment = (
      (await ownerList.json()).items as { id: string; situation: string }[]
    ).find((item) => item.situation === extracted.situation);
    expect(judgment).toBeDefined();
    const list = await call(app, starter, "GET", "/api/judgment-cases");
    expect(list.status).toBe(200);
    expect
      .soft(
        (await list.json()).items.some(
          (item: { id: string }) => item.id === judgment?.id,
        ),
      )
      .toBe(true);
    const detail = await call(
      app,
      starter,
      "GET",
      `/api/judgment-cases/${judgment?.id}`,
    );
    expect.soft(detail.status).toBe(200);
  });

  it("allows exactly one concurrent extraction for a registered document", async () => {
    let extractionCalls = 0;
    const { app } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          extractionCalls += 1;
          await new Promise((resolve) => setTimeout(resolve, 50));
          return [extracted];
        },
      },
    });
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const document = (await (
      await call(app, owner, "POST", "/api/documents", {
        title: "同時抽出",
        url: "https://example.test/concurrent.pdf",
      })
    ).json()) as { id: string };
    const responses = await Promise.all([
      call(app, owner, "POST", `/api/documents/${document.id}/extractions`),
      call(app, owner, "POST", `/api/documents/${document.id}/extractions`),
    ]);
    expect
      .soft(responses.map((response) => response.status).sort())
      .toEqual([200, 409]);
    const conflict = responses.find((response) => response.status === 409);
    expect
      .soft(conflict && (await conflict.json()))
      .toEqual({ error: "Conflict" });
    expect.soft(extractionCalls).toBe(1);
    const documents = await call(app, owner, "GET", "/api/documents");
    expect(
      (await documents.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("review");
  });

  it("grants the starter visibility of extracted organization judgments but not another user", async () => {
    const { app, owner, document } = await setup();
    const starter = await createUserWithPermissions(app, owner, {
      email: "starter@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const other = await createUserWithPermissions(app, owner, {
      email: "other@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    expect(
      (
        await call(
          app,
          starter,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          app,
          starter,
          "PUT",
          `/api/documents/${document.id}/status`,
          { status: "extracted" },
        )
      ).status,
    ).toBe(200);
    const ownerList = await call(app, owner, "GET", "/api/judgment-cases");
    expect(ownerList.status).toBe(200);
    const judgment = (
      (await ownerList.json()).items as { id: string; situation: string }[]
    ).find((item) => item.situation === extracted.situation);
    expect(judgment).toBeDefined();
    for (const [cookie, visible] of [
      [starter, true],
      [other, false],
      [owner, true],
    ] as const) {
      const list = await call(app, cookie, "GET", "/api/judgment-cases");
      expect(
        (await list.json()).items.some(
          (item: { id: string }) => item.id === judgment?.id,
        ),
      ).toBe(visible);
      const detail = await call(
        app,
        cookie,
        "GET",
        `/api/judgment-cases/${judgment?.id}`,
      );
      expect(detail.status).toBe(visible ? 200 : 404);
    }
    const scoped = await call(
      app,
      starter,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(scoped.status).toBe(200);
    expect((await scoped.json()).items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: judgment?.id })]),
    );
    const otherScoped = await call(
      app,
      other,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(otherScoped.status).toBe(200);
    expect((await otherScoped.json()).items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: judgment?.id })]),
    );
  });

  it("does not grant legacy documents visibility through a NULL registrant", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => [
          {
            ...extracted,
            deciders: [{ name: "別組織の判断者", organization: "O2" }],
          },
        ],
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "O1");
    await createOrganization(app, admin, "O2");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "legacy-document-registrant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["O1"],
      organizationNames: ["O1"],
    });
    const viewer = await createUserWithPermissions(app, admin, {
      email: "legacy-document-viewer@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["O1"],
      organizationNames: ["O1"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "移行前の資料",
        url: "https://example.test/legacy-document.pdf",
      })
    ).json()) as { id: string };

    expect(
      (
        await call(
          app,
          registrant,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          app,
          registrant,
          "PUT",
          `/api/documents/${document.id}/status`,
          { status: "extracted" },
        )
      ).status,
    ).toBe(200);
    const savedDocument =
      await dependencies.documentRepository.findDocumentById(
        "tenant-a",
        document.id,
      );
    if (!savedDocument) throw new Error("Document not found");
    await dependencies.documentRepository.updateDocument({
      ...savedDocument,
      registeredByUserId: null,
    });

    const cases = await call(
      app,
      viewer,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(cases.status).toBe(200);
    expect((await cases.json()).items).toEqual([]);
  });

  it("does not grant a non-registrant extractor visibility of a NULL-registrant document", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => [extracted],
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "抽出者組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "null-registrant-document-owner@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["抽出者組織"],
      organizationNames: ["抽出者組織"],
    });
    const extractor = await createUserWithPermissions(app, admin, {
      email: "null-registrant-document-extractor@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["抽出者組織"],
      organizationNames: ["抽出者組織"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "登録者なしの資料",
        url: "https://example.test/null-registrant.pdf",
      })
    ).json()) as { id: string };
    const savedDocument =
      await dependencies.documentRepository.findDocumentById(
        "tenant-a",
        document.id,
      );
    if (!savedDocument) throw new Error("Document not found");
    await dependencies.documentRepository.updateDocument({
      ...savedDocument,
      registeredByUserId: null,
      registeredBySuperadmin: false,
    });

    expect(
      (
        await call(
          app,
          extractor,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          app,
          extractor,
          "PUT",
          `/api/documents/${document.id}/status`,
          { status: "extracted" },
        )
      ).status,
    ).toBe(200);

    const scoped = await call(
      app,
      extractor,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(scoped.status).toBe(200);
    expect((await scoped.json()).items).toEqual([]);
    const list = await call(app, extractor, "GET", "/api/judgment-cases");
    expect(list.status).toBe(200);
    expect((await list.json()).items).toEqual([]);
  });

  it("does not grant visibility to an existing judgment's unrelated organization", async () => {
    let extractionCount = 0;
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          extractionCount += 1;
          return extractionCount === 1
            ? [
                {
                  ...extracted,
                  deciders: [{ name: "既存判断者", organization: "既存組織" }],
                },
              ]
            : [extracted];
        },
      },
    });
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const firstDocumentResponse = await call(
      app,
      owner,
      "POST",
      "/api/documents",
      {
        title: "既存組織の資料",
        url: "https://example.test/first.pdf",
      },
    );
    expect(firstDocumentResponse.status).toBe(201);
    const firstDocument = (await firstDocumentResponse.json()) as {
      id: string;
    };
    expect(
      (
        await call(
          app,
          owner,
          "POST",
          `/api/documents/${firstDocument.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    const existingOrganization =
      await dependencies.organizationRepository.findOrganizationByName(
        "tenant-a",
        "既存組織",
      );
    if (!existingOrganization)
      throw new Error("Existing organization not found");
    const secondDocumentResponse = await call(
      app,
      owner,
      "POST",
      "/api/documents",
      {
        title: "登録済み資料",
        url: "https://example.test/second.pdf",
      },
    );
    expect(secondDocumentResponse.status).toBe(201);
    const secondDocument = (await secondDocumentResponse.json()) as {
      id: string;
      status: string;
    };
    expect(secondDocument.status).toBe("registered");
    await dependencies.judgmentCaseRepository.saveJudgmentCase({
      id: "existing-unrelated-judgment",
      tenantId: "tenant-a",
      situation: "既存組織だけの判断",
      decision: "既存判断",
      reason: "既存理由",
      quote: extracted.quote,
      documentId: secondDocument.id,
      page: extracted.page,
      decidedOn: null,
      criteriaIds: [],
      deciders: [
        {
          id: "existing-unrelated-decider",
          name: "既存判断者",
          organizationId: existingOrganization.id,
        },
      ],
      status: "extracted",
    });
    const starter = await createUserWithPermissions(app, owner, {
      email: "visibility-starter@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const before = await call(app, starter, "GET", "/api/judgment-cases");
    expect(before.status).toBe(200);
    expect(
      (await before.json()).items.some(
        (item: { id: string }) => item.id === "existing-unrelated-judgment",
      ),
    ).toBe(false);
    expect(
      (
        await call(
          app,
          starter,
          "POST",
          `/api/documents/${secondDocument.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    const after = await call(app, starter, "GET", "/api/judgment-cases");
    expect(after.status).toBe(200);
    expect(
      (await after.json()).items.some(
        (item: { id: string }) => item.id === "existing-unrelated-judgment",
      ),
    ).toBe(false);
  });

  it.each(["review", "extracted"] as const)(
    "rejects re-extraction of a document in %s status",
    async (status) => {
      const { app, owner, document } = await setup();
      const starter = await createUserWithPermissions(app, owner, {
        email: `re-extraction-${status}@example.com`,
        permissions: ["registerDocuments", "viewJudgmentCases"],
        viewableOrganizationNames: [],
        organizationNames: [],
      });
      const first = await call(
        app,
        starter,
        "POST",
        `/api/documents/${document.id}/extractions`,
      );
      expect(first.status).toBe(200);
      expect(await first.json()).toEqual({ status: "review" });
      if (status === "extracted") {
        expect(
          (
            await call(
              app,
              starter,
              "PUT",
              `/api/documents/${document.id}/status`,
              { status },
            )
          ).status,
        ).toBe(200);
      }
      const retry = await call(
        app,
        starter,
        "POST",
        `/api/documents/${document.id}/extractions`,
      );
      const list = await call(app, starter, "GET", "/api/documents");
      expect(list.status).toBe(200);
      const documents = (await list.json()).items as {
        id: string;
        status: string;
      }[];
      expect.soft(retry.status).toBe(409);
      expect.soft(await retry.json()).toEqual({ error: "Conflict" });
      expect
        .soft(documents.find((item) => item.id === document.id)?.status)
        .toBe(status);
    },
  );

  it("attributes missing decider organizations to the registrant organization", async () => {
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () =>
          extractedWithMissingDeciderOrganizations,
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "登録者組織");
    await createOrganization(app, admin, "抽出された組織");
    await createOrganization(app, admin, "判断者名なし組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "registrant-with-organization@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["登録者組織"],
      organizationNames: ["登録者組織"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "欠落した判断者情報の資料",
        url: "https://example.test/missing-decider.pdf",
      })
    ).json()) as { id: string };

    const extraction = await call(
      app,
      registrant,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(extraction.status).toBe(200);
    const scoped = await call(
      app,
      registrant,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(scoped.status).toBe(200);
    const items = (await scoped.json()).items as {
      situation: string;
      deciders: { name: string; organizationName: string }[];
    }[];
    expect(items.map((item) => item.situation).sort()).toEqual([
      "判断者が書かれていない状況",
      "組織が書かれていない状況",
    ]);
    expect(items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          situation: "判断者が書かれていない状況",
          deciders: [
            expect.objectContaining({
              name: "",
              organizationName: "登録者組織",
            }),
          ],
        }),
        expect.objectContaining({
          situation: "組織が書かれていない状況",
          deciders: [
            expect.objectContaining({
              name: "組織なしの判断者",
              organizationName: "登録者組織",
            }),
          ],
        }),
      ]),
    );
    expect(
      await dependencies.organizationRepository.findOrganizationByName(
        "tenant-a",
        "",
      ),
    ).toBeNull();
  });

  it("hides a judgment from a registrant who cannot view its decider organization", async () => {
    const { app } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => [
          {
            ...extracted,
            deciders: [{ name: "別組織の判断者", organization: "別組織" }],
          },
        ],
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "登録者組織");
    await createOrganization(app, admin, "別組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "scoped-registrant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["登録者組織"],
      organizationNames: ["登録者組織"],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "登録者の閲覧範囲の資料",
        url: "https://example.test/scoped-registrant.pdf",
      })
    ).json()) as { id: string };
    expect(
      (
        await call(
          app,
          registrant,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    const response = await call(
      app,
      registrant,
      "GET",
      `/api/documents/${document.id}/judgment-cases`,
    );
    expect(response.status).toBe(200);
    expect((await response.json()).items).toEqual([]);
  });

  it("shows fallback judgments only to users who can view the registrant organization", async () => {
    const { app } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () =>
          extractedWithMissingDeciderOrganizations,
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    await createOrganization(app, admin, "登録者組織");
    await createOrganization(app, admin, "抽出された組織");
    await createOrganization(app, admin, "別組織");
    const registrant = await createUserWithPermissions(app, admin, {
      email: "visibility-registrant@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: ["登録者組織"],
      organizationNames: ["登録者組織"],
    });
    const sameOrganizationViewer = await createUserWithPermissions(app, admin, {
      email: "same-organization-viewer@example.com",
      permissions: ["viewJudgmentCases"],
      viewableOrganizationNames: ["登録者組織"],
      organizationNames: ["登録者組織"],
    });
    const otherOrganizationViewer = await createUserWithPermissions(
      app,
      admin,
      {
        email: "other-organization-viewer@example.com",
        permissions: ["viewJudgmentCases"],
        viewableOrganizationNames: ["別組織"],
        organizationNames: ["別組織"],
      },
    );
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "組織別の可視性資料",
        url: "https://example.test/visibility.pdf",
      })
    ).json()) as { id: string };
    expect(
      (
        await call(
          app,
          registrant,
          "POST",
          `/api/documents/${document.id}/extractions`,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          app,
          registrant,
          "PUT",
          `/api/documents/${document.id}/status`,
          {
            status: "extracted",
          },
        )
      ).status,
    ).toBe(200);

    const sameOrganizationCases = await call(
      app,
      sameOrganizationViewer,
      "GET",
      "/api/judgment-cases",
    );
    expect(sameOrganizationCases.status).toBe(200);
    expect(
      (await sameOrganizationCases.json()).items.map(
        (item: { situation: string }) => item.situation,
      ),
    ).toEqual(
      expect.arrayContaining([
        "判断者が書かれていない状況",
        "組織が書かれていない状況",
      ]),
    );
    const otherOrganizationCases = await call(
      app,
      otherOrganizationViewer,
      "GET",
      "/api/judgment-cases",
    );
    expect(otherOrganizationCases.status).toBe(200);
    expect(
      (await otherOrganizationCases.json()).items.some(
        (item: { situation: string }) =>
          item.situation === "判断者が書かれていない状況" ||
          item.situation === "組織が書かれていない状況",
      ),
    ).toBe(false);
  });

  it("rejects extraction before starting when the registrant has no organization", async () => {
    let extractionCalls = 0;
    const { app, dependencies } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          extractionCalls += 1;
          return extractedWithMissingDeciderOrganizations;
        },
      },
    });
    const admin = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const registrant = await createUserWithPermissions(app, admin, {
      email: "registrant-without-organization@example.com",
      permissions: ["registerDocuments", "viewJudgmentCases"],
      viewableOrganizationNames: [],
      organizationNames: [],
    });
    const document = (await (
      await call(app, registrant, "POST", "/api/documents", {
        title: "組織未設定の資料",
        url: "https://example.test/no-organization.pdf",
      })
    ).json()) as { id: string };

    const extraction = await call(
      app,
      registrant,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(extraction.status).toBe(409);
    expect(await extraction.json()).toEqual({
      error: "Registrant organization is required",
    });
    expect(extractionCalls).toBe(0);
    const savedDocument =
      await dependencies.documentRepository.findDocumentById(
        "tenant-a",
        document.id,
      );
    expect(savedDocument?.status).toBe("registered");
  });
});

describe("document registration URL scheme", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.test/a",
    "file:///example",
  ])("accepts and stores a document URL: %s", async (url) => {
    const { app, dependencies } = await createApiFixture();
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(app, owner, "POST", "/api/documents", {
      title: "Sample document",
      url,
    });
    expect(response.status).toBe(201);
    const document = (await response.json()) as { id: string };
    const saved = await dependencies.documentRepository.findDocumentById(
      "tenant-a",
      document.id,
    );
    expect(saved?.url).toBe(url);
  });

  it("accepts an http document URL", async () => {
    const { app } = await createApiFixture();
    const owner = await loginAs(
      app,
      "admin@example.com",
      "correct-password-123",
    );
    const response = await call(app, owner, "POST", "/api/documents", {
      title: "http資料",
      url: "http://example.test/document.pdf",
    });
    expect(response.status).toBe(201);
  });
});
