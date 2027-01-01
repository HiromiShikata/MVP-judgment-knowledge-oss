import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const persistDir =
  process.env.E2E_PERSIST_DIR ?? mkdtempSync(join(tmpdir(), "document-e2e-"));
process.env.AI_DAILY_EXTRACTION_LIMIT ??= "1000";
const port = Number(process.env.E2E_PORT ?? "8799");
const paidPort = Number(process.env.E2E_PAID_PORT ?? "8800");
const password = process.env.E2E_PASSWORD ?? "local-e2e-password";
const flagOffPort = Number(process.env.E2E_FLAG_OFF_PORT ?? String(port + 2));
const flagOffPersistDir =
  process.env.E2E_FLAG_OFF_PERSIST_DIR ??
  mkdtempSync(join(tmpdir(), "document-e2e-off-"));
process.env.E2E_FLAG_OFF_PERSIST_DIR = flagOffPersistDir;
const limitPort = Number(process.env.E2E_LIMIT_PORT ?? String(port + 3));
const limitPersistDir = mkdtempSync(join(tmpdir(), "document-e2e-limit-"));
process.env.E2E_LIMIT_BASE_URL = `http://127.0.0.1:${limitPort}`;
const selectedProjects = process.argv
  .filter((arg) => arg.startsWith("--project="))
  .map((arg) => arg.slice("--project=".length));
const runsProject = (name: string): boolean =>
  selectedProjects.length === 0 || selectedProjects.includes(name);
if (runsProject("paid-saas"))
  process.env.E2E_MAIL_DIR ??= mkdtempSync(join(tmpdir(), "paid-saas-mail-"));
const mvpServer = {
  command: "pnpm run e2e:server",
  url: `http://127.0.0.1:${port}/login`,
  reuseExistingServer: false,
  stdout: "pipe" as const,
  stderr: "pipe" as const,
  env: {
    E2E_PORT: String(port),
    E2E_PERSIST_DIR: persistDir,
    E2E_DOCUMENT_EXTRACTION_FLAG: "1",
    E2E_PASSWORD: password,
    E2E_PREPARED_DIR:
      process.env.E2E_PREPARED_DIR ?? `${process.cwd()}/.e2e-prepared`,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
  },
};
const paidServer = {
  command: "pnpm run e2e:server:paid-saas",
  port: paidPort,
  reuseExistingServer: true,
  timeout: 600_000,
  env: {
    ...process.env,
    E2E_PAID_PORT: String(paidPort),
    E2E_PASSWORD: password,
  },
};
const flagOffServer = {
  command: "pnpm run e2e:server",
  url: `http://127.0.0.1:${flagOffPort}/login`,
  reuseExistingServer: false,
  stdout: "pipe" as const,
  stderr: "pipe" as const,
  env: {
    E2E_PORT: String(flagOffPort),
    E2E_PERSIST_DIR: flagOffPersistDir,
    E2E_PASSWORD: password,
    E2E_PREPARED_DIR:
      process.env.E2E_PREPARED_DIR ?? `${process.cwd()}/.e2e-prepared`,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
  },
};
const limitServer = {
  command: "pnpm run e2e:server",
  url: `http://127.0.0.1:${limitPort}/login`,
  reuseExistingServer: false,
  stdout: "pipe" as const,
  stderr: "pipe" as const,
  env: {
    E2E_PORT: String(limitPort),
    E2E_PERSIST_DIR: limitPersistDir,
    E2E_DOCUMENT_EXTRACTION_FLAG: "1",
    AI_DAILY_EXTRACTION_LIMIT: "1",
    E2E_PASSWORD: password,
    E2E_PREPARED_DIR:
      process.env.E2E_PREPARED_DIR ?? `${process.cwd()}/.e2e-prepared`,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
  },
};
export default defineConfig({
  testDir: "e2e",
  retries: 0,
  fullyParallel: true,
  webServer: [
    ...(runsProject("mvp") || runsProject("flag-on") ? [mvpServer] : []),
    ...(runsProject("paid-saas") ? [paidServer] : []),
    ...(runsProject("flag-off") || process.env.E2E_FLAG_OFF_SERVER === "1"
      ? [flagOffServer, limitServer]
      : []),
  ],
  projects: [
    {
      name: "mvp",
      testIgnore: [/paid-saas.*\.spec\.ts$/, "**/flag-off.spec.ts"],
      use: {
        ...devices["Desktop Chrome"],
        browserName: "chromium",
        baseURL: `http://127.0.0.1:${port}`,
      },
    },
    {
      name: "flag-on",
      testIgnore: ["**/flag-off.spec.ts", /paid-saas.*\.spec\.ts$/],
    },
    {
      name: "flag-off",
      testMatch: "**/flag-off.spec.ts",
      use: { baseURL: `http://127.0.0.1:${flagOffPort}` },
    },
    {
      name: "paid-saas",
      testMatch: ["paid-saas.spec.ts", "paid-saas-administration.spec.ts"],
      outputDir: "test-results/paid-saas-run",
      timeout: 180_000,
      use: {
        ...devices["Desktop Chrome"],
        browserName: "chromium",
        baseURL: `http://127.0.0.1:${paidPort}`,
        launchOptions: { executablePath: process.env.E2E_CHROME_EXECUTABLE },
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
