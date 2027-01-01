import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  boxOf,
  capture,
  createRole,
  createUser,
  detailValue,
  expectNoHorizontalOverflow,
  expectTitleSizeMatchesDashboard,
  logIn,
  logOut,
  noShot,
  payForPlan,
  signUpAccount,
  uniqueEmail,
} from "./paid-saas-steps";

const memberPassword = "paid-saas-member-2026";

const refusedResponse = (page: Page, path: string) =>
  page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === path &&
      response.request().method() === "GET" &&
      response.status() === 403,
  );

test("g: the Owner builds a role and a user, and the user sees only what the role allows", async ({
  page,
}) => {
  const owner = uniqueEmail("g", "owner");
  const member = uniqueEmail("g", "member");
  const shot = (name: string) => capture(page, `g-${name}`);
  await signUpAccount(
    page,
    { email: owner, tenantName: "権限テスト株式会社", userName: "管理 花子" },
    shot,
  );
  await payForPlan(page, shot);

  await createRole(page, "閲覧だけの担当");
  await page
    .getByRole("row", { name: "閲覧だけの担当" })
    .getByRole("link", { name: "編集" })
    .click();
  await page.getByRole("checkbox", { name: "判断の事例の閲覧" }).check();
  await page.getByRole("checkbox", { name: "判断軸の閲覧" }).check();
  await capture(page, "g-role-permissions-selected");
  const saved = page.waitForResponse(
    (response) =>
      /^\/api\/roles\/[^/]+$/.test(new URL(response.url()).pathname) &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await saved).ok()).toBeTruthy();
  const reloaded = page.waitForResponse(
    (response) =>
      /^\/api\/roles\/[^/]+$/.test(new URL(response.url()).pathname) &&
      response.request().method() === "GET",
  );
  await page.reload();
  await reloaded;
  await expect(
    page.getByRole("checkbox", { name: "判断の事例の閲覧" }),
  ).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "相談" })).not.toBeChecked();

  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "g-role-permissions");
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  await createUser(page, {
    email: member,
    name: "閲覧 次郎",
    password: memberPassword,
    roleName: "閲覧だけの担当",
  });
  await page.goto("/users?userStatus=invited");
  await expect(
    page.getByRole("button", { name: "閲覧 次郎", exact: true }),
  ).toBeVisible();
  await capture(page, "g-user-created");

  await logOut(page);
  await logIn(page, member, memberPassword);
  await expect(
    page.getByRole("link", { name: "判断の事例", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "利用者", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "ロール", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "監査ログ", exact: true }),
  ).toHaveCount(0);
  await capture(page, "g-member-dashboard");

  await page.goto("/users");
  await expect(page.getByText("この画面を開く権限がありません")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
  await capture(page, "g-member-users-refused");

  await page.goto("/roles");
  await expect(page.getByText("この画面を開く権限がありません")).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);

  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "g-member-dashboard");
  await expectNoHorizontalOverflow(page);
  await page.goto("/judgment-cases");
  await capture(page, "g-member-judgment-cases");
  await expectNoHorizontalOverflow(page);
  await page.goto("/users");
  await expect(page.getByText("この画面を開く権限がありません")).toBeVisible();
  await capture(page, "g-member-users-refused");
  await expectNoHorizontalOverflow(page);
});

const addRoleOnRolesPage = async (page: Page, name: string) => {
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/roles" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "ロールを作成" }).click();
  await page.getByLabel("ロール名").fill(name);
  await page.getByRole("button", { name: "作成", exact: true }).click();
  expect((await created).ok()).toBeTruthy();
  await expect(page.getByLabel("ロール名")).toHaveValue("");
  await page
    .getByRole("dialog", { name: "ロールを作成" })
    .getByRole("button", { name: "閉じる" })
    .click();
};

test("h: the audit log lists the actions of scene g, loads older entries, and refuses a user without viewAuditLog", async ({
  page,
}) => {
  const owner = uniqueEmail("h", "owner");
  const limited = uniqueEmail("h", "limited");
  const shot = (name: string) => capture(page, `h-${name}`);
  await signUpAccount(
    page,
    { email: owner, tenantName: "監査テスト株式会社", userName: "監査 花子" },
    shot,
  );
  await payForPlan(page, shot);
  const tabs = [page];
  for (let tab = 1; tab < 4; tab++) tabs.push(await page.context().newPage());
  await Promise.all(
    tabs.map(async (tab, tabIndex) => {
      await tab.goto("/roles");
      for (let index = tabIndex + 1; index <= 49; index += tabs.length) {
        await addRoleOnRolesPage(
          tab,
          `監査用ロール ${String(index).padStart(2, "0")}`,
        );
      }
    }),
  );
  for (const tab of tabs.slice(1)) await tab.close();
  await page.goto("/roles");
  await addRoleOnRolesPage(page, "監査なし");
  await createUser(page, {
    email: limited,
    name: "監査 次郎",
    password: memberPassword,
    roleName: "監査なし",
  });

  const firstPage = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/audit-log" &&
      response.request().method() === "GET",
  );
  await page.getByRole("link", { name: "監査ログ", exact: true }).click();
  await firstPage;
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(50);
  const newest = rows.first();
  await expect(newest).toContainText("利用者の発行");
  await expect(newest).toContainText(owner);
  await expect(newest.locator("time")).toHaveAttribute(
    "datetime",
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/,
  );
  await expect(
    page.locator("tbody tr").filter({ hasText: "ロールの作成" }).first(),
  ).toContainText(owner);
  await expect(
    page.getByRole("cell", { name: "規約への同意", exact: true }),
  ).toHaveCount(0);
  await capture(page, "h-audit-first-page");
  await expectNoHorizontalOverflow(page);
  await expectTitleSizeMatchesDashboard(page);

  const olderPage = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/audit-log" &&
      response.request().method() === "GET" &&
      new URL(response.url()).searchParams.has("beforeEntryId"),
  );
  await page.getByRole("button", { name: "さらに読み込む" }).click();
  await olderPage;
  await expect.poll(() => rows.count()).toBeGreaterThan(50);
  await expect(
    page.getByRole("cell", { name: "規約への同意", exact: true }),
  ).toBeVisible();
  await capture(page, "h-audit-older-entries");

  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "h-audit-log");
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  await logOut(page);
  await logIn(page, limited, memberPassword);
  await expect(
    page.getByRole("link", { name: "監査ログ", exact: true }),
  ).toHaveCount(0);
  const refused = refusedResponse(page, "/api/audit-log");
  await page.goto("/audit-log");
  await refused;
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "監査ログを見る権限がありません。" }),
  ).toBeVisible();
  await expect(page.locator("tbody tr")).toHaveCount(0);
  await capture(page, "h-limited-user-refused");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "h-limited-user-refused");
  await expectNoHorizontalOverflow(page);
});

test("j: the export holds the Owner's company and no other company's records", async ({
  page,
  browser,
}, testInfo) => {
  const ownerA = uniqueEmail("j", "a");
  const ownerB = uniqueEmail("j", "b");
  const shotA = (name: string) => capture(page, `j-${name}`);
  await signUpAccount(
    page,
    { email: ownerA, tenantName: "書き出しA株式会社", userName: "書出 花子" },
    shotA,
  );
  await payForPlan(page, shotA);
  await createRole(page, "A社だけの担当");

  const contextB = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
  });
  try {
    const pageB = await contextB.newPage();
    await signUpAccount(
      pageB,
      { email: ownerB, tenantName: "書き出しB株式会社", userName: "書出 太郎" },
      noShot,
    );
    await payForPlan(pageB, noShot);
    await createRole(pageB, "B社だけの担当");
  } finally {
    await contextB.close();
  }

  const exported = page.waitForEvent("download");
  await page.goto("/tenant-export");
  await expect(page.getByRole("link", { name: "JSON で書き出す" })).toHaveClass(
    /\bprimary\b/,
  );
  const cards = await page
    .locator("section.card")
    .evaluateAll((elements) =>
      elements.map((element) => element.getBoundingClientRect()),
    );
  expect(cards).toHaveLength(3);
  for (let index = 1; index < cards.length; index++) {
    const previous = cards[index - 1];
    const current = cards[index];
    expect(
      (current?.top ?? 0) - (previous?.bottom ?? 0),
    ).toBeGreaterThanOrEqual(16);
  }
  await page.getByRole("link", { name: "JSON で書き出す" }).click();
  const download = await exported;
  const file = readFileSync(await download.path(), "utf8");
  expect(file).toContain("書き出しA株式会社");
  expect(file).toContain("A社だけの担当");
  expect(file).toContain(ownerA);
  expect(file).not.toContain("書き出しB株式会社");
  expect(file).not.toContain("B社だけの担当");
  expect(file).not.toContain(ownerB);
  await shotA("tenant-export");
  await page.setViewportSize({ width: 375, height: 812 });
  await shotA("tenant-export");
  await expectNoHorizontalOverflow(page);
});

test("k: the user limit is refused with a clear message and nothing is charged", async ({
  page,
}) => {
  const owner = uniqueEmail("k", "owner");
  const second = uniqueEmail("k", "second");
  const third = uniqueEmail("k", "third");
  const shot = (name: string) => capture(page, `k-${name}`);
  await signUpAccount(
    page,
    { email: owner, tenantName: "上限テスト株式会社", userName: "上限 花子" },
    shot,
  );
  await payForPlan(page, shot);
  await createRole(page, "上限の担当");
  await createUser(page, {
    email: second,
    name: "上限 次郎",
    password: memberPassword,
    roleName: "上限の担当",
  });
  await page.goto("/users?userStatus=invited");
  await expect(
    page.getByRole("button", { name: "上限 次郎", exact: true }),
  ).toBeVisible();

  await page.goto("/users");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("メールアドレス").fill(third);
  await dialog.getByLabel("名前").fill("上限 三郎");
  await dialog.getByLabel("パスワード").fill(memberPassword);
  const refused = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/users" &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "発行", exact: true }).click();
  expect((await refused).status()).toBe(409);
  await expect(dialog.getByRole("alert")).toHaveText(
    /^利用者数の上限（2 人）に達したため、次の更新日（\d{4}年\d{1,2}月\d{1,2}日）まで追加できません。$/,
  );
  await capture(page, "k-user-limit-refused");
  await page.setViewportSize({ width: 375, height: 812 });
  await capture(page, "k-user-limit-refused");
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  const contract = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/subscription" &&
      response.request().method() === "GET",
  );
  await page.goto("/subscription");
  await contract;
  await expect(detailValue(page, "状態")).toHaveText("利用中");
  await expect(detailValue(page, "料金")).toContainText("11,000");
  await capture(page, "k-contract-unchanged");

  const listed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/users" &&
      response.request().method() === "GET",
  );
  await page.goto("/users?userStatus=invited");
  await listed;
  await expect(
    page.getByRole("button", { name: "上限 次郎", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "上限 三郎", exact: true }),
  ).toHaveCount(0);
});

const internalSsoIssuer = "https://sso.corp.internal";
const publicSsoIssuer = "https://accounts.google.com";
const inventedSsoClientId = "judgment-knowledge-e2e-invented-client-id";

test("i: the Owner is refused an internal provider, saves Google, and a user of the domain is sent to the provider", async ({
  page,
  baseURL,
}) => {
  const ssoDomain = `sso-${Date.now()}.example.test`;
  const owner = uniqueEmail("i", "owner");
  const member = `sso-member-${Date.now()}@${ssoDomain}`;
  const shot = (name: string) => capture(page, `i-${name}`);
  await signUpAccount(
    page,
    {
      email: owner,
      tenantName: "シングルサインオン株式会社",
      userName: "SSO 花子",
    },
    shot,
  );
  await payForPlan(page, shot);
  await page.goto("/settings");
  await page.getByLabel("許可するメールドメイン").fill(ssoDomain);
  const domainSaved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/tenant-settings" &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "設定を保存" }).click();
  expect((await domainSaved).ok()).toBeTruthy();
  await createRole(page, "SSO の利用者");
  await createUser(page, {
    email: member,
    name: "SSO 次郎",
    password: memberPassword,
    roleName: "SSO の利用者",
  });

  await page.goto("/sso-settings");
  await page.getByLabel("発行者の URL").fill(internalSsoIssuer);
  await page.getByLabel("クライアント ID").fill(inventedSsoClientId);
  await page
    .getByLabel("クライアントシークレット")
    .fill("e2e-invented-client-secret");
  await page.getByLabel("有効").check();
  await expect(
    page.getByRole("button", { name: "保存", exact: true }),
  ).toHaveClass(/\bprimary\b/);
  const enabledBox = await boxOf(page, 'input[name="enabled"]');
  const saveBox = await boxOf(page, 'form button[type="submit"]');
  expect(saveBox.y).toBeGreaterThanOrEqual(
    enabledBox.y + enabledBox.height + 8,
  );
  const refused = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/tenant-oidc-connection" &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await refused).ok()).toBeFalsy();
  await expect(page.getByRole("alert")).toHaveText(
    "保存できませんでした。入力内容を確認してください。",
  );
  await shot("sso-internal-issuer-refused");

  await page.getByLabel("発行者の URL").fill(publicSsoIssuer);
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/tenant-oidc-connection" &&
      response.request().method() === "PUT",
  );
  await page.getByRole("button", { name: "保存", exact: true }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect(page.getByRole("status")).toHaveText("保存しました。");
  await shot("sso-saved");

  await logOut(page);
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  const providerRequest = page.waitForRequest(
    (request) => new URL(request.url()).hostname === "accounts.google.com",
  );
  await page.getByLabel("会社のアカウントでログイン").fill(member);
  await page.getByRole("button", { name: "シングルサインオンへ進む" }).click();
  const authorizationUrl = new URL((await providerRequest).url());
  expect(authorizationUrl.origin).toBe(publicSsoIssuer);
  expect(authorizationUrl.pathname).toBe("/o/oauth2/v2/auth");
  expect(authorizationUrl.searchParams.get("response_type")).toBe("code");
  expect(authorizationUrl.searchParams.get("client_id")).toBe(
    inventedSsoClientId,
  );
  expect(authorizationUrl.searchParams.get("redirect_uri")).toBe(
    new URL("/api/auth/oidc/callback", baseURL).toString(),
  );
  expect(authorizationUrl.searchParams.get("state")).toMatch(/.+/);
  expect(authorizationUrl.searchParams.get("nonce")).toMatch(/.+/);
  expect(authorizationUrl.searchParams.get("code_challenge")).toMatch(/.+/);
  expect(authorizationUrl.searchParams.get("code_challenge_method")).toBe(
    "S256",
  );
});
