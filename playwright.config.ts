import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? "8799");
const paidPort = Number(process.env.E2E_PAID_PORT ?? "8800");
const password = process.env.E2E_PASSWORD ?? "local-e2e-password";

const selectedProjects = process.argv
  .filter((arg) => arg.startsWith("--project="))
  .map((arg) => arg.slice("--project=".length));
const runsProject = (name: string): boolean =>
  selectedProjects.length === 0 || selectedProjects.includes(name);
if (runsProject("paid-saas")) {
  process.env.E2E_MAIL_DIR ??= mkdtempSync(join(tmpdir(), "paid-saas-mail-"));
}

const mvpServer = {
  command: "pnpm run e2e:server",
  url: `http://127.0.0.1:${port}/login`,
  reuseExistingServer: false,
  env: {
    E2E_PORT: String(port),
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

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  fullyParallel: true,
  webServer: [
    ...(runsProject("mvp") ? [mvpServer] : []),
    ...(runsProject("paid-saas") ? [paidServer] : []),
  ],
  projects: [
    {
      name: "mvp",
      testIgnore: /paid-saas.*\.spec\.ts$/,
      use: {
        ...devices["Desktop Chrome"],
        browserName: "chromium",
        baseURL: `http://127.0.0.1:${port}`,
      },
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
        launchOptions: {
          executablePath: process.env.E2E_CHROME_EXECUTABLE,
        },
      },
    },
  ],
});
