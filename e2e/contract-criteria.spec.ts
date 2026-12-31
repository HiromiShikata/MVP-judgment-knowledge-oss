import { type ChildProcess, spawn } from "node:child_process";
import net from "node:net";
import { expect, test } from "@playwright/test";
import { submitLogin } from "./session-login";

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await submitLogin(page, superAdmin.email, superAdmin.password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード", exact: true }),
  ).toBeVisible();
}

const navigateDataPaths: Record<string, string> = {
  相談の履歴: "/api/consultations",
  組織: "/api/organizations",
  利用者: "/api/users",
  ロール: "/api/roles",
};

async function navigateTo(
  page: import("@playwright/test").Page,
  title: string,
) {
  const dataPath = navigateDataPaths[title];
  const dataResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === dataPath &&
      response.ok(),
  );
  await page.getByRole("link", { name: title, exact: true }).click();
  await dataResponse;
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
}

async function freePort() {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no free port");
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function startConfiguredServer(): Promise<{
  process: ChildProcess;
  baseURL: string;
}> {
  const port = await freePort();
  const serverProcess = spawn("pnpm", ["run", "e2e:server"], {
    env: {
      ...process.env,
      E2E_PORT: String(port),
      E2E_PASSWORD: superAdmin.password,
      GOOGLE_CLIENT_ID: "e2e-google-client-id",
      GOOGLE_CLIENT_SECRET: "e2e-google-client-secret",
    },
    detached: true,
    stdio: "ignore",
  });
  if (serverProcess.pid === undefined)
    throw new Error("server process did not start");
  let lastError: unknown;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/login`);
      if (response.ok)
        return { process: serverProcess, baseURL: `http://127.0.0.1:${port}` };
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  stopProcessGroup(serverProcess);
  throw new Error("configured e2e server did not start", { cause: lastError });
}

function stopProcessGroup(serverProcess: ChildProcess) {
  if (serverProcess.pid === undefined) return;
  try {
    process.kill(-serverProcess.pid, "SIGTERM");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
  try {
    process.kill(-serverProcess.pid, "SIGKILL");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
}

test.describe("configured Google login", () => {
  let configuredServer:
    | Awaited<ReturnType<typeof startConfiguredServer>>
    | undefined;

  test.beforeAll(async () => {
    configuredServer = await startConfiguredServer();
  });

  test.afterAll(() => {
    if (configuredServer) stopProcessGroup(configuredServer.process);
  });

  test("login exposes Google login only when configured and starts its request", async ({
    page,
    browser,
  }) => {
    if (!configuredServer)
      throw new Error("configured e2e server is unavailable");
    await page.goto("/login");
    await expect(
      page.getByRole("link", { name: "Google でログイン" }),
    ).toHaveCount(0);
    await expect(page.getByText("または", { exact: true })).toHaveCount(0);

    const configuredContext = await browser.newContext({
      baseURL: configuredServer.baseURL,
    });
    const configuredPage = await configuredContext.newPage();
    await configuredPage.route("https://accounts.google.com/**", (route) =>
      route.abort(),
    );
    try {
      await configuredPage.goto("/login");
      const googleLink = configuredPage.getByRole("link", {
        name: "Google でログイン",
      });
      await expect(googleLink).toHaveAttribute(
        "href",
        "/api/auth/google/start",
      );
      await expect(
        configuredPage.getByText("または", { exact: true }),
      ).toBeVisible();
      const startRequest = configuredPage.waitForRequest(
        "**/api/auth/google/start",
      );
      const googleRequest = configuredPage.waitForRequest(
        "https://accounts.google.com/**",
      );
      await googleLink.click();
      await expect((await startRequest).url()).toContain(
        "/api/auth/google/start",
      );
      await googleRequest;
    } finally {
      await configuredContext.close();
    }
  });
});

test("login shows the Google callback failure alert", async ({ page }) => {
  await page.goto("/login?error=google");
  await expect(page.getByRole("alert")).toHaveText(
    "Google でログインできませんでした",
  );
});

test("password login keeps successful and wrong-password behavior", async ({
  page,
}) => {
  await page.goto("/login");
  await submitLogin(page, superAdmin.email, superAdmin.password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード", exact: true }),
  ).toBeVisible();
  await page.goto("/login");
  await submitLogin(page, superAdmin.email, "wrong-password");
  await expect(page.getByRole("alert")).toHaveText(
    "メールアドレスまたはパスワードが正しくありません",
  );
});

test("consultation history exposes criteria and q search", async ({ page }) => {
  await page.route("**/api/consultations?*", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "history-contract",
            situation: "測定値が不安定",
            askedBy: { name: "管理者" },
            recorded: false,
          },
        ],
        total: 1,
      }),
    }),
  );
  await page.route("**/api/consultations/history-contract", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: "history-contract",
        situation: "測定値が不安定",
        createdAt: "2026-12-01T00:00:00Z",
        askedBy: { id: "user-1", name: "管理者" },
        judgmentCases: [
          {
            id: "case-1",
            situation: "測定値が不安定",
            decision: "再測定する",
            reason: "入力を確認する",
            criteria: [
              { id: "criterion-1", name: "安全性" },
              { id: "criterion-2", name: "後方互換性" },
            ],
            decidedOn: "2026-11-30",
            citation: null,
            deciders: [],
          },
        ],
        recordedJudgment: null,
      }),
    }),
  );
  await signIn(page);
  await navigateTo(page, "相談の履歴");
  const table = page.locator("table").first();
  await expect(table.locator("thead th")).toHaveText([
    "相談の内容",
    "判断軸",
    "状態",
  ]);
  await expect(
    page.getByText("安全性、後方互換性", { exact: true }),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "検索" }).fill("測定値");
  await expect(page).toHaveURL(
    /\/consultations\?[^#]*q=%E6%B8%AC%E5%AE%9A%E5%80%A4/,
  );
  await expect(
    table.getByText("測定値が不安定", { exact: true }),
  ).toBeVisible();
});

test("organization list displays unique cited document titles", async ({
  page,
}) => {
  await page.route("**/api/organizations", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "organization-1",
            name: "example-organization",
            tenantId: "tenant-a",
            userCount: 0,
            judgmentCaseCount: 2,
            documentTitles: ["設計判断ガイド", "テスト結果"],
          },
        ],
        total: 1,
      }),
    }),
  );
  await signIn(page);
  await navigateTo(page, "組織");
  const table = page.locator("table").last();
  await expect(table.locator("thead th")).toContainText(["出典の資料"]);
  await expect(
    table.getByText("設計判断ガイド、テスト結果", { exact: true }),
  ).toBeVisible();
});

test("user list keeps the contract column order and organization names", async ({
  page,
}) => {
  await page.route("**/api/users*", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "user-1",
            name: "テスト利用者",
            email: "user@example.test",
            status: "active",
            roles: [{ id: "role-1", name: "レビュアー" }],
            organizations: [{ id: "organization-1", name: "開発組織" }],
            viewableOrganizations: [{ id: "organization-2", name: "閲覧組織" }],
          },
          {
            id: "user-2",
            name: "閲覧なし利用者",
            email: "no-view@example.test",
            status: "active",
            roles: [{ id: "role-1", name: "レビュアー" }],
            organizations: [],
            viewableOrganizations: [],
          },
          {
            id: "user-3",
            name: "招待利用者",
            email: "invited@example.test",
            status: "invited",
            roles: [{ id: "role-1", name: "レビュアー" }],
            organizations: [],
            viewableOrganizations: [],
          },
        ],
        total: 3,
      }),
    }),
  );
  await page.route("**/api/roles", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], total: 0 }),
    }),
  );
  await page.route("**/api/organizations", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ items: [], total: 0 }),
    }),
  );
  await signIn(page);
  await navigateTo(page, "利用者");
  const table = page.locator("table").first();
  await expect(table.locator("thead th")).toHaveText([
    "氏名",
    "Google アカウント",
    "テナント",
    "ロール",
    "所属組織",
    "閲覧組織",
    "状態",
    "操作",
  ]);
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator("td").nth(0)).toHaveText("テスト利用者");
  await expect(rows.nth(0).locator("td").nth(1)).toHaveText("登録済み");
  await expect(rows.nth(0).locator("td").nth(4)).toHaveText("開発組織");
  await expect(rows.nth(0).locator("td").nth(5)).toHaveText("閲覧組織");
  await expect(rows.nth(1).locator("td").nth(0)).toHaveText("閲覧なし利用者");
  await expect(rows.nth(1).locator("td").nth(1)).toHaveText("登録済み");
  await expect(rows.nth(1).locator("td").nth(4)).toHaveText("—");
  await expect(rows.nth(1).locator("td").nth(5)).toHaveText("—");
  await page.getByRole("tab", { name: "招待中" }).click();
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(
    table.locator("tbody tr").first().locator("td").nth(0),
  ).toHaveText("招待利用者");
  await expect(
    table.locator("tbody tr").first().locator("td").nth(1),
  ).toHaveText("招待済み");
  await page.getByRole("textbox", { name: "検索" }).fill("招待利用者");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await page
    .getByRole("textbox", { name: "検索" })
    .fill("invited@example.test");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await page.getByRole("button", { name: "発行" }).click();
  await expect(
    page
      .getByRole("dialog", { name: "利用者を発行" })
      .getByLabel("メールアドレス"),
  ).toBeVisible();
});

test("role list displays SuperAdmin as fixed and non-editable", async ({
  page,
}) => {
  await page.route("**/api/roles", async (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        items: [
          {
            id: "superadmin",
            name: "SuperAdmin",
            kind: "superadmin",
            permissions: [],
            userCount: 1,
          },
        ],
        total: 1,
      }),
    }),
  );
  await signIn(page);
  await navigateTo(page, "ロール");
  const row = page.locator("table tbody tr").first();
  await expect(row).toContainText("SuperAdmin");
  await expect(row).toContainText("固定");
  await expect(row).toContainText("—");
  await expect(row).toContainText("不可");
  await expect(row.getByRole("link", { name: "編集" })).toHaveCount(0);
  await expect(row.getByRole("button", { name: "削除" })).toHaveCount(0);
});
