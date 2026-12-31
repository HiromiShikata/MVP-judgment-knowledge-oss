import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.E2E_PORT ?? "8799");

export default defineConfig({
  testDir: "e2e",
  retries: 0,
  fullyParallel: true,
  webServer: {
    command: "pnpm run e2e:server",
    url: `http://127.0.0.1:${port}/login`,
    reuseExistingServer: false,
    env: {
      E2E_PORT: String(port),
      E2E_PASSWORD: process.env.E2E_PASSWORD ?? "local-e2e-password",
      E2E_PREPARED_DIR:
        process.env.E2E_PREPARED_DIR ?? `${process.cwd()}/.e2e-prepared`,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
      GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
    },
  },
  use: {
    ...devices["Desktop Chrome"],
    browserName: "chromium",
    baseURL: `http://127.0.0.1:${port}`,
  },
});
