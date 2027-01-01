import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderWranglerConfig } from "./renderWranglerConfig";

const repositoryRoot = path.resolve(import.meta.dirname, "../..");
const input = {
  workerName: "judgment-worker",
  databaseName: "judgment-db",
  databaseId: "database-example-id",
  bucketName: "judgment-documents",
  previewBucketName: "judgment-documents-preview",
  projectRoot: repositoryRoot,
  consultationMatcher: "none" as const,
};

describe("renderWranglerConfig", () => {
  it("derives the rendered config from the repository wrangler.toml", () => {
    const source = readFileSync(
      path.join(repositoryRoot, "wrangler.toml"),
      "utf8",
    );
    const config = renderWranglerConfig(input);

    expect(source).toContain('compatibility_date = "2026-12-26"');
    expect(config).toContain('name = "judgment-worker"');
    expect(config).toContain('compatibility_date = "2026-12-26"');
    expect(config).toContain(
      `[assets]\ndirectory = "${path.join(repositoryRoot, "web/dist")}"\nbinding = "ASSETS"\nnot_found_handling = "single-page-application"\nrun_worker_first = ["/api/*"]`,
    );
    expect(config).toContain('not_found_handling = "single-page-application"');
    expect(config).toContain('run_worker_first = ["/api/*"]');
    expect(config).toContain('database_name = "judgment-db"');
    expect(config).toContain('database_id = "database-example-id"');
    expect(config).toContain('bucket_name = "judgment-documents"');
    expect(config).toContain(
      'preview_bucket_name = "judgment-documents-preview"',
    );
    expect(config).toContain('CONSULTATION_MATCHER = "none"');
  });

  it("renders the assets section with the ASSETS binding", () => {
    const config = renderWranglerConfig(input);
    const assetsSection = config
      .match(/\[assets\]\n([\s\S]*?)(?=\n\[|$)/)?.[1]
      .trimEnd();

    expect(assetsSection).toBe(
      `directory = "${path.join(repositoryRoot, "web/dist")}"\nbinding = "ASSETS"\nnot_found_handling = "single-page-application"\nrun_worker_first = ["/api/*"]`,
    );
  });

  it("carries through sections added to the project wrangler.toml", () => {
    const projectRoot = mkdtempSync(
      path.join(os.tmpdir(), "render-wrangler-config-"),
    );
    try {
      const source = readFileSync(
        path.join(repositoryRoot, "wrangler.toml"),
        "utf8",
      );
      writeFileSync(
        path.join(projectRoot, "wrangler.toml"),
        `${source}\n[observability]\nenabled = true\n`,
      );

      const config = renderWranglerConfig({ ...input, projectRoot });

      expect(config).toContain("[observability]\nenabled = true");
    } finally {
      rmSync(projectRoot, { force: true, recursive: true });
    }
  });

  it.each([
    {
      matcher: "anthropic" as const,
      expected: [
        `[assets]\ndirectory = "${path.join(repositoryRoot, "web/dist")}"\nbinding = "ASSETS"\nnot_found_handling = "single-page-application"\nrun_worker_first = ["/api/*"]`,
        'CONSULTATION_MATCHER = "anthropic"',
      ],
      forbidden: [
        "[ai]",
        "AI_DAILY_CONSULTATION_LIMIT",
        "AI_DAILY_EXTRACTION_LIMIT",
      ],
    },
    {
      matcher: "none" as const,
      expected: [
        `[assets]\ndirectory = "${path.join(repositoryRoot, "web/dist")}"\nbinding = "ASSETS"\nnot_found_handling = "single-page-application"\nrun_worker_first = ["/api/*"]`,
        'CONSULTATION_MATCHER = "none"',
      ],
      forbidden: [
        "[ai]",
        "AI_DAILY_CONSULTATION_LIMIT",
        "AI_DAILY_EXTRACTION_LIMIT",
      ],
    },
    {
      matcher: "workers-ai" as const,
      expected: [
        `[assets]\ndirectory = "${path.join(repositoryRoot, "web/dist")}"\nbinding = "ASSETS"\nnot_found_handling = "single-page-application"\nrun_worker_first = ["/api/*"]`,
        '[vars]\nCONSULTATION_MATCHER = "workers-ai"',
        '[ai]\nbinding = "AI"',
        'AI_DAILY_CONSULTATION_LIMIT = "100"',
        'AI_DAILY_EXTRACTION_LIMIT = "20"',
      ],
      forbidden: [],
    },
  ])(
    "renders the consultation matcher configuration for $matcher",
    ({ matcher, expected, forbidden }) => {
      const config = renderWranglerConfig({
        ...input,
        consultationMatcher: matcher,
      });

      for (const line of expected) expect(config).toContain(line);
      for (const line of forbidden) expect(config).not.toContain(line);
    },
  );

  it("allows workers-ai daily limits to be overridden", () => {
    const config = renderWranglerConfig({
      ...input,
      consultationMatcher: "workers-ai",
      consultationDailyLimit: "250",
      extractionDailyLimit: "35",
    } as typeof input & {
      consultationDailyLimit: string;
      extractionDailyLimit: string;
    });

    expect(config).toContain('AI_DAILY_CONSULTATION_LIMIT = "250"');
    expect(config).toContain('AI_DAILY_EXTRACTION_LIMIT = "35"');
  });

  it("rejects an unsupported consultation matcher", () => {
    expect(() =>
      renderWranglerConfig({
        ...input,
        consultationMatcher: "unsupported" as never,
      }),
    ).toThrow();
  });

  it.each(["", "Upper-case", "bad_name", "a".repeat(64)])(
    "rejects invalid name %j",
    (name) => {
      expect(() =>
        renderWranglerConfig({ ...input, workerName: name }),
      ).toThrow();
    },
  );

  it("rejects the local placeholder as a non-local database id", () => {
    expect(() =>
      renderWranglerConfig({ ...input, databaseId: "local-development" }),
    ).toThrow();
  });
});
