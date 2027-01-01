import { expect, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const owner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
async function openLogin(page: Page) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}
async function signIn(page: Page, email: string, password: string) {
  await submitLogin(page, email, password);
}
async function navigate(page: Page, title: string) {
  const link = page.getByRole("link", { name: title, exact: true });
  const menu = page.getByRole("button", { name: "メニュー" });
  await expect(link.or(menu)).toBeVisible();
  if (!(await link.isVisible())) await menu.click();
  await link.click();
}

test("shows the owner's tenant name on the users screen without requesting the tenant list", async ({
  page,
}) => {
  await openLogin(page);
  await signIn(page, owner.email, owner.password);
  const tenantRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/tenants") {
      tenantRequests.push(request.url());
    }
  });
  await page.goto("/users");
  await expect(
    page.getByRole("heading", { name: "利用者", exact: true }),
  ).toBeVisible();
  const body = await (await page.request.get("/api/session")).json();
  const ownerCard = page.getByRole("region", { name: "テナントの Owner" });
  const ownerCell = ownerCard.getByRole("row").nth(1).getByRole("cell").nth(1);
  await expect(ownerCell).toContainText(body.user.name);
  await expect(ownerCell).not.toHaveText("—");
  expect(tenantRequests).toEqual([]);
});

test("returns to an unauthenticated deep link after login", async ({
  page,
}) => {
  await page.goto("/consultations/new");
  await expect(page.getByText("Unauthorized")).toHaveCount(0);
  await expect(page).toHaveURL(/\/login\?next=%2Fconsultations%2Fnew/i);
  await signIn(page, superAdmin.email, superAdmin.password);
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await expect(page.getByText("Unauthorized")).toHaveCount(0);
});

test("returns to the consultation screen when the session expires during an operation", async ({
  page,
}) => {
  await openLogin(page);
  await signIn(page, superAdmin.email, superAdmin.password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  await page.goto("/consultations/new");
  const situation = page.getByRole("textbox", { name: "状況" });
  await expect(situation).toBeVisible();
  await situation.fill("セッション切れの試験");
  await page.context().clearCookies();
  await page.getByRole("button", { name: "相談する" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fconsultations%2Fnew/i);
  await signIn(page, superAdmin.email, superAdmin.password);
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await expect(page.getByRole("textbox", { name: "状況" })).toBeVisible();
});

test("denies the user administration screen to a member", async ({ page }) => {
  await openLogin(page);
  await signIn(page, superAdmin.email, superAdmin.password);
  await navigate(page, "ロール");
  await page.getByRole("button", { name: "ロールを作成" }).click();
  await page.getByRole("dialog").getByLabel("ロール名").fill("Member");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "作成", exact: true })
    .click();
  await expect(page.getByText("保存しました")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "閉じる" })
    .click();
  await navigate(page, "利用者");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "利用者を発行" });
  await dialog.getByLabel("メールアドレス").fill("member@example.test");
  await dialog.getByLabel("名前").fill("Test Member");
  await dialog.getByLabel("パスワード").fill("member-test-password");
  await dialog.getByLabel("Member", { exact: true }).first().check();
  await dialog.getByRole("button", { name: "発行", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await signIn(page, "member@example.test", "member-test-password");
  await expect(page.getByRole("button", { name: "ログアウト" })).toBeVisible();
  await page.goto("/users");
  await expect(page.getByText("この画面を開く権限がありません")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "発行", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "CSV の取り込み" }),
  ).toHaveCount(0);
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`consultation error spacing at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openLogin(page);
    await signIn(page, superAdmin.email, superAdmin.password);
    await navigate(page, "相談");
    await page.getByRole("button", { name: "相談する" }).click();
    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    const drop = page.locator(".area-situation label.drop");
    const controls = page.locator(".area-situation .consult-controls");
    const [alertBox, dropBox, controlsBox] = await Promise.all([
      alert.boundingBox(),
      drop.boundingBox(),
      controls.boundingBox(),
    ]);
    if (!alertBox || !dropBox || !controlsBox)
      throw new Error("layout box is missing");
    const gapBetween = (
      first: { y: number; height: number },
      second: { y: number; height: number },
    ) =>
      Math.max(
        second.y - (first.y + first.height),
        first.y - (second.y + second.height),
      );
    const errorGap = gapBetween(controlsBox, alertBox);
    const controlGap = gapBetween(dropBox, controlsBox);
    expect(errorGap).toBeGreaterThanOrEqual(8);
    expect(controlGap).toBeGreaterThanOrEqual(8);
    expect(Math.abs(errorGap - controlGap)).toBeLessThanOrEqual(1);
  });
}

test("redirects when the users list request receives 401", async ({ page }) => {
  await openLogin(page);
  await signIn(page, superAdmin.email, superAdmin.password);
  await page.goto("/users");
  await expect(
    page.getByRole("button", { name: "発行", exact: true }),
  ).toBeVisible();
  await page.locator(".user-list-table").waitFor();
  await page.route("**/api/users?q=*", async (route) => {
    await page.evaluate(() => window.history.replaceState(null, "", "/users"));
    await route.continue();
  });
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  const response = page.waitForResponse(
    (value) =>
      new URL(value.url()).pathname === "/api/users" && value.status() === 401,
  );
  await page.locator(".toolbar input").fill("expired");
  await response;
  await expect(page).toHaveURL(/\/login\?next=%2Fusers/i);
});

test("redirects when a user creation request receives 401", async ({
  page,
}) => {
  await openLogin(page);
  await signIn(page, superAdmin.email, superAdmin.password);
  await page.goto("/users");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "利用者を発行" });
  await dialog.getByLabel("メールアドレス").fill("expired@example.test");
  await dialog.getByLabel("名前").fill("Test user");
  await dialog.getByLabel("パスワード").fill("test-password-123");
  await page.evaluate(() => window.history.replaceState(null, "", "/users"));
  await page.waitForLoadState("networkidle");
  await page.context().clearCookies();
  const response = page.waitForResponse(
    (value) =>
      new URL(value.url()).pathname === "/api/users" &&
      value.request().method() === "POST" &&
      value.status() === 401,
  );
  await dialog.getByRole("button", { name: "発行", exact: true }).click();
  await response;
  await expect(page).toHaveURL(/\/login\?next=%2Fusers/i);
});

test("shows the organization column on the criteria list and the security title", async ({
  page,
}) => {
  await openLogin(page);
  await signIn(page, superAdmin.email, superAdmin.password);
  await page.goto("/judgment-criteria");
  await expect(
    page.getByRole("columnheader", { name: "組織", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "資料", exact: true }),
  ).toHaveCount(0);
  await page.goto("/account-security");
  await expect(
    page.getByRole("heading", { level: 1, name: "セキュリティ", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "二要素認証", exact: true }),
  ).toBeVisible();
});

test("hides Google on the settings screen when this server cannot offer it, and explains a refused save", async ({
  page,
}) => {
  await openLogin(page);
  await signIn(page, owner.email, owner.password);
  await page.goto("/settings");
  const settingsCard = page.getByRole("region", { name: "テナントのログイン" });
  await expect(
    settingsCard.getByRole("checkbox", { name: "パスワード" }),
  ).toBeVisible();
  await expect(
    settingsCard.getByRole("checkbox", { name: "Google", exact: true }),
  ).toHaveCount(0);
  await settingsCard.getByRole("checkbox", { name: "パスワード" }).uncheck();
  await settingsCard.getByRole("button", { name: "設定を保存" }).click();
  await expect(
    page.getByText("Google でのログインを使えない", { exact: false }),
  ).toBeVisible();
});
