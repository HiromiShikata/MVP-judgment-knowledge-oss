import { describe, expect, it } from "vitest";
import {
  call,
  createApiFixture,
  loginAs,
  seedJudgmentCases,
} from "./testSupport/apiFixture.js";

const adminEmail = "admin@example.com";
const adminPassword = "correct-password-123";

const upload = async (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
  title: string,
  file: File,
) =>
  app.request(
    new Request("https://app.example/api/documents", {
      method: "POST",
      headers: { cookie },
      body: (() => {
        const form = new FormData();
        form.set("title", title);
        form.set("file", file);
        return form;
      })(),
    }),
  );

const createRegisteredPdf = async (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
) => {
  const response = await upload(
    app,
    cookie,
    "登録PDF",
    new File([new Uint8Array([37, 80, 68, 70])], "registered.pdf", {
      type: "application/pdf",
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string; status: string };
};

describe("documents REST API", () => {
  it("registers a URL document with the exact registered shape", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const response = await call(app, cookie, "POST", "/api/documents", {
      title: "URL資料",
      url: "https://example.test/source.pdf",
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      title: "URL資料",
      kind: "url",
      url: "https://example.test/source.pdf",
      status: "registered",
    });
  });

  it("registers a multipart PDF document", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    expect((await createRegisteredPdf(app, cookie)).status).toBe("registered");
  });

  it("rejects a multipart non-PDF file with 400", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const response = await upload(
      app,
      cookie,
      "不正資料",
      new File(["not pdf"], "notes.txt", { type: "text/plain" }),
    );
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Bad Request");
  });

  it("keeps extracted cases hidden until review is promoted to extracted", async () => {
    const extractedCase = {
      situation: "抽出された状況",
      decision: "抽出された判断",
      reason: "抽出された理由",
      page: 7,
      quote: "抽出された引用",
      criteria: ["抽出基準"],
      deciders: [{ name: "抽出者", organization: "抽出組織" }],
    };
    const documentExtraction = {
      extractJudgmentCases: async () => [extractedCase],
    };
    const { app } = await createApiFixture({ documentExtraction });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    const extraction = await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(extraction.status).toBe(200);
    expect(await extraction.json()).toMatchObject({ status: "review" });
    const before = await call(app, cookie, "GET", "/api/judgment-cases");
    expect((await before.json()).items).toHaveLength(seedJudgmentCases.length);
    const filteredBefore = await call(
      app,
      cookie,
      "GET",
      `/api/judgment-cases?document=${document.id}`,
    );
    expect((await filteredBefore.json()).items).toHaveLength(0);
    const consultation = await call(app, cookie, "POST", "/api/consultations", {
      situation: "抽出された状況",
    });
    expect(
      (await consultation.json()).judgmentCases.some(
        (item: { situation: string }) => item.situation === "抽出された状況",
      ),
    ).toBe(false);
    const promoted = await call(
      app,
      cookie,
      "PUT",
      `/api/documents/${document.id}/status`,
      { status: "extracted" },
    );
    expect(promoted.status).toBe(200);
    const after = await call(app, cookie, "GET", "/api/judgment-cases");
    const afterItems = (await after.json()).items as {
      situation: string;
      citation: { quote: string; page: number };
    }[];
    expect(afterItems).toHaveLength(seedJudgmentCases.length + 1);
    const filteredAfter = await call(
      app,
      cookie,
      "GET",
      `/api/judgment-cases?document=${document.id}`,
    );
    const cases = (await filteredAfter.json()).items as {
      situation: string;
      citation: { quote: string; page: number };
    }[];
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({
      situation: "抽出された状況",
      citation: { quote: "抽出された引用", page: 7 },
    });
  });

  it("does not add a duplicate case for the same document, page, and quote", async () => {
    const documentExtraction = {
      extractJudgmentCases: async () => [
        {
          situation: "重複状況",
          decision: "重複判断",
          reason: "重複理由",
          page: 2,
          quote: "同じ引用",
          criteria: ["重複基準"],
          deciders: [{ name: "重複者", organization: "重複組織" }],
        },
      ],
    };
    const { app } = await createApiFixture({ documentExtraction });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    const list = await call(app, cookie, "GET", "/api/documents");
    const documentItems = (await list.json()).items as {
      title: string;
      judgmentCaseCount: number;
    }[];
    expect(
      documentItems.find((item) => item.title === "登録PDF")?.judgmentCaseCount,
    ).toBe(1);
  });

  it("marks a failed extraction as failed and returns 502", async () => {
    const { app } = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          throw new Error("extractor failed");
        },
      },
    });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    const response = await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(502);
    expect((await response.json()).error).toBe("Bad Gateway");
    const list = await call(app, cookie, "GET", "/api/documents");
    const documentItems = (await list.json()).items as {
      title: string;
      status: string;
    }[];
    expect(documentItems.find((item) => item.title === "登録PDF")?.status).toBe(
      "failed",
    );
  });

  it("returns 503 when document extraction is not configured", async () => {
    const { app } = await createApiFixture({ documentExtraction: null });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    const response = await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(503);
    expect((await response.json()).error).toBe("Service Unavailable");
  });

  it("keeps a successful zero-case extraction in review", async () => {
    const { app } = await createApiFixture({
      documentExtraction: { extractJudgmentCases: async () => [] },
    });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    const response = await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "review" });
    const documents = await call(app, cookie, "GET", "/api/documents");
    expect(
      (await documents.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("review");
  });

  it("returns uploaded PDF bytes from the file endpoint", async () => {
    const { app } = await createApiFixture();
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    const response = await call(
      app,
      cookie,
      "GET",
      `/api/documents/${document.id}/file`,
    );
    expect(response.status).toBe(200);
    expect(Array.from(new Uint8Array(await response.arrayBuffer()))).toEqual([
      37, 80, 68, 70,
    ]);
  });

  it.each([
    ["registered", "review"],
    ["failed", "extracted"],
  ])(
    "rejects invalid document status transition from %s to %s",
    async (from, status) => {
      const { app } = await createApiFixture(
        from === "failed"
          ? {
              documentExtraction: {
                extractJudgmentCases: async () => {
                  throw new Error("extractor failed");
                },
              },
            }
          : {},
      );
      const cookie = await loginAs(app, adminEmail, adminPassword);
      const document = await createRegisteredPdf(app, cookie);
      if (from === "failed") {
        const extraction = await call(
          app,
          cookie,
          "POST",
          `/api/documents/${document.id}/extractions`,
        );
        expect(extraction.status).toBe(502);
      }
      const response = await call(
        app,
        cookie,
        "PUT",
        `/api/documents/${document.id}/status`,
        { status },
      );
      expect(response.status).toBe(409);
    },
  );

  it("allows repeated PUT extracted after the document is extracted", async () => {
    const documentExtraction = {
      extractJudgmentCases: async () => [],
    };
    const { app } = await createApiFixture({ documentExtraction });
    const cookie = await loginAs(app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(app, cookie);
    await call(
      app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    const first = await call(
      app,
      cookie,
      "PUT",
      `/api/documents/${document.id}/status`,
      { status: "extracted" },
    );
    const second = await call(
      app,
      cookie,
      "PUT",
      `/api/documents/${document.id}/status`,
      { status: "extracted" },
    );
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect((await second.json()).status).toBe("extracted");
  });
});
