import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const persistDir =
  process.env.E2E_PERSIST_DIR ?? mkdtempSync(join(tmpdir(), "document-e2e-"));
process.env.E2E_PERSIST_DIR = persistDir;
process.env.AI_DAILY_EXTRACTION_LIMIT ??= "1000";

const port = Number(process.env.E2E_PORT ?? "8799");
const flagOffPort = Number(process.env.E2E_FLAG_OFF_PORT ?? String(port + 1));
const flagOffPersistDir =
  process.env.E2E_FLAG_OFF_PERSIST_DIR ??
  mkdtempSync(join(tmpdir(), "document-e2e-off-"));
process.env.E2E_FLAG_OFF_PERSIST_DIR = flagOffPersistDir;
const limitPort = Number(process.env.E2E_LIMIT_PORT ?? String(port + 2));
const limitPersistDir = mkdtempSync(join(tmpdir(), "document-e2e-limit-"));
process.env.E2E_LIMIT_BASE_URL = `http://127.0.0.1:${limitPort}`;

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  fullyParallel: true,
  webServer: [
    {
      command: "pnpm run e2e:server",
      url: `http://127.0.0.1:${port}/login`,
      reuseExistingServer: false,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        E2E_PORT: String(port),
        E2E_PERSIST_DIR: persistDir,
        E2E_DOCUMENT_EXTRACTION_FLAG: "1",
        E2E_PASSWORD: process.env.E2E_PASSWORD ?? "local-e2e-password",
        E2E_PREPARED_DIR:
          process.env.E2E_PREPARED_DIR ?? `${process.cwd()}/.e2e-prepared`,
        GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
        GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
      },
    },
    ...(process.env.E2E_FLAG_OFF_SERVER === "1"
      ? [
          {
            command: "pnpm run e2e:server",
            url: `http://127.0.0.1:${flagOffPort}/login`,
            reuseExistingServer: false,
            stdout: "pipe",
            stderr: "pipe",
            env: {
              E2E_PORT: String(flagOffPort),
              E2E_PERSIST_DIR: flagOffPersistDir,
              E2E_PASSWORD: process.env.E2E_PASSWORD ?? "local-e2e-password",
              E2E_PREPARED_DIR:
                process.env.E2E_PREPARED_DIR ??
                `${process.cwd()}/.e2e-prepared`,
              GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
              GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
            },
          },
          {
            command: "pnpm run e2e:server",
            url: `http://127.0.0.1:${limitPort}/login`,
            reuseExistingServer: false,
            stdout: "pipe",
            stderr: "pipe",
            env: {
              E2E_PORT: String(limitPort),
              E2E_PERSIST_DIR: limitPersistDir,
              E2E_DOCUMENT_EXTRACTION_FLAG: "1",
              AI_DAILY_EXTRACTION_LIMIT: "1",
              E2E_PASSWORD: process.env.E2E_PASSWORD ?? "local-e2e-password",
              E2E_PREPARED_DIR:
                process.env.E2E_PREPARED_DIR ??
                `${process.cwd()}/.e2e-prepared`,
              GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
              GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
            },
          },
        ]
      : []),
  ],
  projects: [
    {
      name: "flag-on",
      testIgnore: "**/flag-off.spec.ts",
    },
    {
      name: "flag-off",
      testMatch: "**/flag-off.spec.ts",
      use: {
        baseURL: `http://127.0.0.1:${flagOffPort}`,
      },
    },
  ],
  use: {
    ...devices["Desktop Chrome"],
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    baseURL: `http://127.0.0.1:${port}`,
  },
});
