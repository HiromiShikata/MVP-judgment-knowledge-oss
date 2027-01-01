import { describe, expect, it, vi } from "vitest";
import { AiDailyLimitExceededError } from "../../external/AiDailyLimitExceededError.js";
import { WorkersAiDocumentExtractionAdapter } from "../../external/WorkersAiDocumentExtractionAdapter.js";
import { call, createApiFixture, loginAs } from "./testSupport/apiFixture.js";

const adminEmail = "admin@example.com";
const adminPassword = "correct-password-123";

const upload = async (
  app: ReturnType<typeof import("./createApp.js").createApp>,
  cookie: string,
  file: File,
) =>
  app.request(
    new Request("https://app.example/api/documents", {
      method: "POST",
      headers: { cookie },
      body: (() => {
        const form = new FormData();
        form.set("title", "制限確認PDF");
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
    new File([new Uint8Array([37, 80, 68, 70])], "registered.pdf", {
      type: "application/pdf",
    }),
  );
  expect(response.status).toBe(201);
  return (await response.json()) as { id: string; status: string };
};

const dailyLimitResponse = {
  error:
    "1日の利用上限に達しました。2026年12月31日 09:00（日本時間）以降に利用できます。",
  resumeAt: "2026-12-31T00:00:00.000Z",
};

describe("createApp consultation daily limit mapping", () => {
  it("returns 429 JSON with resumeAt for AiDailyLimitExceededError", async () => {
    const fixture = await createApiFixture({
      consultationMatching: {
        rankJudgmentCases: async () => {
          throw new AiDailyLimitExceededError(new Date("2026-12-31T00:00:00Z"));
        },
      },
    });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      "/api/consultations",
      {
        situation: "利用上限を超えた相談",
      },
    );
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(dailyLimitResponse);
  });

  it("returns 429 and preserves document status for extraction daily limit", async () => {
    const fixture = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          throw new AiDailyLimitExceededError(
            new Date("2026-12-31T00:00:00.000Z"),
          );
        },
      },
    });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(fixture.app, cookie);
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual(dailyLimitResponse);

    const documents = await call(fixture.app, cookie, "GET", "/api/documents");
    expect(
      (await documents.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("registered");
  });

  it("recovers on a second extraction after a daily limit error", async () => {
    let attempts = 0;
    const fixture = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          attempts += 1;
          if (attempts === 1)
            throw new AiDailyLimitExceededError(
              new Date("2026-12-31T00:00:00.000Z"),
            );
          return [
            {
              situation: "抽出された状況",
              decision: "抽出された判断",
              reason: "抽出された理由",
              page: 1,
              quote: "抽出された引用",
              criteria: ["抽出基準"],
              deciders: [{ name: "抽出者", organization: "抽出組織" }],
            },
          ];
        },
      },
    });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(fixture.app, cookie);
    const first = await call(
      fixture.app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(first.status).toBe(429);

    const second = await call(
      fixture.app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ status: "review" });
  });

  it("returns review for a zero-case extraction", async () => {
    const documentExtraction = new WorkersAiDocumentExtractionAdapter({
      ai: {
        run: vi.fn().mockResolvedValue({
          choices: [{ message: { content: JSON.stringify({ cases: [] }) } }],
        }),
        toMarkdown: vi
          .fn()
          .mockResolvedValue([
            { name: "資料.pdf", format: "markdown", data: "資料の本文" },
          ]),
      },
      usageRepository: { reserve: vi.fn(async () => true) },
      dailyLimit: 3,
      now: () => new Date("2026-12-30T12:00:00Z"),
      fetch: vi.fn(),
    });
    const fixture = await createApiFixture({ documentExtraction });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(fixture.app, cookie);
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect.soft(response.status).toBe(200);
    expect.soft(await response.json()).toEqual({ status: "review" });
    const documents = await call(fixture.app, cookie, "GET", "/api/documents");
    expect(
      (await documents.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("review");
  });

  it("returns 502 and marks the document failed for a generic extraction error", async () => {
    const fixture = await createApiFixture({
      documentExtraction: {
        extractJudgmentCases: async () => {
          throw new Error("extractor failed");
        },
      },
    });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const document = await createRegisteredPdf(fixture.app, cookie);
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      `/api/documents/${document.id}/extractions`,
    );
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Bad Gateway" });

    const documents = await call(fixture.app, cookie, "GET", "/api/documents");
    expect(
      (await documents.json()).items.find(
        (item: { id: string }) => item.id === document.id,
      ).status,
    ).toBe("failed");
  });

  it("logs the original error when extraction fails", async () => {
    const extractionError = new Error("boom extraction");
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    try {
      const fixture = await createApiFixture({
        documentExtraction: {
          extractJudgmentCases: async () => {
            throw extractionError;
          },
        },
      });
      const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
      const document = await createRegisteredPdf(fixture.app, cookie);
      const response = await call(
        fixture.app,
        cookie,
        "POST",
        `/api/documents/${document.id}/extractions`,
      );
      expect(response.status).toBe(502);

      const documents = await call(
        fixture.app,
        cookie,
        "GET",
        "/api/documents",
      );
      expect(
        (await documents.json()).items.find(
          (item: { id: string }) => item.id === document.id,
        ).status,
      ).toBe("failed");
      expect(consoleError).toHaveBeenCalledWith(
        "Document extraction failed:",
        "Error",
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("keeps unexpected consultation errors as HTTP 500", async () => {
    const fixture = await createApiFixture({
      consultationMatching: {
        rankJudgmentCases: async () => {
          throw new Error("unexpected");
        },
      },
    });
    const cookie = await loginAs(fixture.app, adminEmail, adminPassword);
    const response = await call(
      fixture.app,
      cookie,
      "POST",
      "/api/consultations",
      {
        situation: "予期しないエラーの相談",
      },
    );
    expect(response.status).toBe(500);
    expect(await response.text()).toBe("Internal Server Error");
  });
});
