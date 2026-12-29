import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const tenantOwner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
type SeedCase = {
  organization: string;
  sourceTitle: string;
  sourceUrl: string;
  situation: string;
  decision: string;
  criteria: string[];
};

const seedCases: SeedCase[] = JSON.parse(
  readFileSync(
    new URL("../data/seed/judgment-cases.json", import.meta.url),
    "utf8",
  ),
);
const organizationName = "meeting-voice-input-android";
const targetCase = seedCases.find((item) =>
  item.situation.startsWith("CI の依存取得"),
);
if (!targetCase) throw new Error("no seed case for the target situation");
const firstSituation = targetCase.situation;
const firstDecision = targetCase.decision;
const firstDocument = targetCase.sourceTitle;
const caseCount = seedCases.length;
const criterionCount = new Set(seedCases.flatMap((item) => item.criteria)).size;
const documentCount = new Set(seedCases.map((item) => item.sourceUrl)).size;
const organizationCaseCount = seedCases.filter(
  (item) => item.organization === organizationName,
).length;
const targetCriterion = targetCase.criteria[0];
const targetCriterionCount = seedCases.filter((item) =>
  item.criteria.includes(targetCriterion),
).length;
const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function openLogin(page: Page) {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
}

async function login(page: Page, email: string, password: string) {
  await page.getByLabel("メールアドレス").fill(email);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function signInAsSuperAdmin(page: Page) {
  await openLogin(page);
  await login(page, superAdmin.email, superAdmin.password);
}

async function signInAsTenantOwner(page: Page) {
  await openLogin(page);
  await login(page, tenantOwner.email, tenantOwner.password);
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
}

async function issueUser(
  page: Page,
  input: { email: string; name: string; role: string; password: string },
) {
  await page.getByRole("link", { name: "利用者" }).click();
  await expect(page.getByRole("heading", { name: "利用者" })).toBeVisible();
  await page.getByRole("button", { name: "発行" }).click();
  const dialog = page.getByRole("dialog", { name: "利用者を発行" });
  await dialog.getByLabel("メールアドレス").fill(input.email);
  await dialog.getByLabel("名前").fill(input.name);
  await dialog.getByLabel("パスワード").fill(input.password);
  await dialog
    .getByRole("group", { name: "ロール" })
    .getByLabel(input.role)
    .check();
  await dialog
    .getByRole("group", { name: "所属組織" })
    .getByLabel(organizationName)
    .check();
  await dialog
    .getByRole("group", { name: "閲覧できる組織" })
    .getByLabel(organizationName)
    .check();
  await dialog.getByRole("button", { name: "発行", exact: true }).click();
  await expect(page.getByRole("cell", { name: input.email })).toBeVisible();
}

test.describe
  .serial("判断ナレッジ MVP stories", () => {
    test("logs in and follows dashboard counts to their lists", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await expect(
        page.getByText("所有者 サンプル", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: `判断の事例 ${caseCount}` }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: `判断軸 ${criterionCount}` }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: `抽出済みの資料 ${documentCount}` }),
      ).toBeVisible();

      await page.getByRole("link", { name: `判断の事例 ${caseCount}` }).click();
      await expect(page).toHaveURL(/\/judgment-cases$/);
      await expect(
        page.getByRole("heading", { name: "判断の事例" }),
      ).toBeVisible();
      await page.goBack();
      await page
        .getByRole("link", {
          name: String(organizationCaseCount),
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/judgment-cases\?organization=/);
      await page.goBack();
      await page
        .getByRole("link", { name: `判断軸 ${criterionCount}` })
        .click();
      await expect(page).toHaveURL(/\/judgment-criteria/);
      await expect(page.getByRole("heading", { name: "判断軸" })).toBeVisible();
    });

    test("consults, cites a similar case, records judgment, and sees the new case in history", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await issueUser(page, {
        email: "member@example.test",
        name: "代理 美穂",
        role: "Owner",
        password: "member-e2e-password",
      });
      await signOut(page);
      await login(page, "member@example.test", "member-e2e-password");
      await page.getByRole("link", { name: "相談", exact: true }).click();
      await page.getByLabel("状況").fill(firstSituation);
      await page.getByLabel("組織").selectOption({ label: organizationName });
      await page.getByRole("button", { name: "相談する" }).click();
      await expect(
        page.getByRole("heading", { name: "似た判断の事例" }),
      ).toBeVisible();
      await expect(
        page.getByRole("paragraph").filter({ hasText: firstSituation }),
      ).toBeVisible();
      await expect(
        page.getByRole("link", {
          name: `${firstSituation} ${firstDecision} ${firstDocument}`,
        }),
      ).toBeVisible();
      await page.getByLabel("判断").fill("高精度地図の情報を使って判断する");
      await page
        .getByLabel("理由")
        .fill("検知範囲外の道路形状まで考慮できるため");
      await page.getByRole("button", { name: "判断を記録" }).click();
      await expect(
        page.getByText("記録しました", { exact: true }),
      ).toBeVisible();
      await page.getByRole("link", { name: "相談の履歴" }).click();
      await expect(
        page.getByRole("row", {
          name: `${firstSituation} 代理 美穂 記録済み`,
        }),
      ).toBeVisible();
      await page.getByRole("link", { name: "判断の事例" }).first().click();
      await expect(
        page.getByText("高精度地図の情報を使って判断する", { exact: true }),
      ).toBeVisible();
    });

    test("filters case list, opens detail, and filters criteria", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "判断の事例" }).first().click();
      await page.getByLabel("検索").fill(firstSituation);
      await expect(
        page.getByRole("link", { name: /高精度地図の情報を使って判断する/ }),
      ).toBeVisible();
      await page
        .getByRole("link", { name: /高精度地図の情報を使って判断する/ })
        .click();
      await expect(
        page.getByRole("heading", { name: "判断の事例の詳細" }),
      ).toBeVisible();
      await expect(
        page.getByText("高精度地図の情報を使って判断する", { exact: true }),
      ).toBeVisible();
      await page.getByRole("link", { name: "判断軸" }).click();
      await page.getByLabel("検索").fill(targetCriterion);
      await expect(
        page.getByText(targetCriterion, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("row", {
          name: new RegExp(
            `^${escapeRegExp(targetCriterion)} ${targetCriterionCount} `,
          ),
        }),
      ).toBeVisible();
    });

    test("registers a document by URL and finds it in the document list", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "資料", exact: true }).click();
      await page.getByRole("button", { name: "登録" }).click();
      const dialog = page.getByRole("dialog", { name: "資料を登録" });
      await dialog.getByLabel("資料名").fill("E2E URL資料");
      await dialog.getByRole("radio", { name: "URL" }).check();
      await dialog
        .getByRole("textbox", { name: "URL" })
        .fill("https://example.com/e2e-document.pdf");
      await dialog.getByRole("button", { name: "登録", exact: true }).click();
      await expect(
        page.getByText("E2E URL資料", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("row", {
          name: /E2E URL資料 registered/,
        }),
      ).toBeVisible();
    });

    test("creates a custom role, issues a scoped user, and enforces its menu permissions", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await issueUser(page, {
        email: "role-e2e@example.test",
        name: "閲覧者E2E",
        role: "Owner",
        password: "role-owner-e2e-password",
      });
      await page.getByRole("link", { name: "ロール" }).click();
      await page.getByLabel("ロール名").fill("事例閲覧E2E");
      await page.getByRole("button", { name: "作成" }).click();
      await page.getByText("事例閲覧E2E", { exact: true }).click();
      await page.getByLabel("判断の事例の閲覧").check();
      await page.getByRole("button", { name: "保存" }).click();
      await expect(page.getByLabel("判断の事例の閲覧")).toBeChecked();
      await issueUser(page, {
        email: "limited-e2e@example.test",
        name: "閲覧限定E2E",
        role: "事例閲覧E2E",
        password: "limited-e2e-password",
      });
      await signOut(page);
      await login(page, "limited-e2e@example.test", "limited-e2e-password");
      await expect(
        page.getByRole("link", { name: "判断の事例" }).first(),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "資料", exact: true }),
      ).toHaveCount(0);
      await page.goto("/documents");
      await expect(page.getByRole("alert")).toHaveText("Forbidden");
      await expect(
        page.getByRole("cell", { name: firstDocument, exact: true }),
      ).toHaveCount(0);
      await page.goto("/");
      await expect(
        page.getByText(firstDocument, { exact: true }),
      ).not.toBeVisible();
    });

    test("adds an organization and imports organizations and users by CSV", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "組織", exact: true }).click();
      await page.getByRole("button", { name: "追加", exact: true }).click();
      const organizationDialog = page.getByRole("dialog");
      await organizationDialog.getByLabel("組織名").fill("E2E 組織");
      await organizationDialog
        .getByRole("button", { name: "追加", exact: true })
        .click();
      await expect(page.getByText("E2E 組織", { exact: true })).toBeVisible();
      await page.getByLabel("CSV ファイル").setInputFiles({
        name: "organizations.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("name\r\nCSV 組織\r\n", "utf8"),
      });
      await expect(page.getByText("CSV 組織", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: "利用者" }).click();
      await expect(page.getByRole("heading", { name: "利用者" })).toBeVisible();
      await page.getByLabel("CSV ファイル").setInputFiles({
        name: "users.csv",
        mimeType: "text/csv",
        buffer: Buffer.from(
          "email,name,roles,organizations,viewableOrganizations\r\ncsv-e2e@example.test,CSV 利用者,Owner,E2E 組織,E2E 組織\r\n",
          "utf8",
        ),
      });
      await expect(
        page.getByText("保存しました", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("csv-e2e@example.test", { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText("保存しました", { exact: true }),
      ).toBeVisible();
    });

    test("updates tenant settings and own display name", async ({ page }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "設定" }).click();
      await page.getByLabel("表示名").fill("管理者 E2E");
      await page
        .getByRole("button", { name: "保存", exact: true })
        .first()
        .click();
      await page.reload();
      await expect(
        page.getByRole("banner").getByText("管理者 E2E", { exact: true }),
      ).toBeVisible();
      await page.getByLabel("パスワード").check();
      await page.getByLabel("許可するメールドメイン").fill("example.test");
      await page.getByRole("button", { name: "設定を保存" }).click();
      await expect(
        page.getByText("保存しました", { exact: true }),
      ).toBeVisible();
    });

    test("creates a tenant with an Owner whose dashboard starts with the sample data", async ({
      page,
    }) => {
      await signInAsSuperAdmin(page);
      await page.getByRole("link", { name: "テナント" }).click();
      await page.getByLabel("テナント名").fill("E2E テナント");
      await page
        .getByLabel("Owner のメールアドレス")
        .fill("tenant-e2e@example.test");
      await page.getByLabel("Owner の名前").fill("新テナントOwner");
      await page
        .getByLabel("Owner のパスワード")
        .fill("tenant-owner-e2e-password");
      await page.getByRole("button", { name: "作成" }).click();
      await expect(
        page.getByText("E2E テナント", { exact: true }),
      ).toBeVisible();
      await signOut(page);
      await login(page, "tenant-e2e@example.test", "tenant-owner-e2e-password");
      await expect(
        page.getByRole("heading", { name: "ダッシュボード" }),
      ).toBeVisible();
      await expect(
        page.getByText(firstDocument, { exact: true }),
      ).not.toBeVisible();
      await expect(page.getByText("0", { exact: true }).first()).toBeVisible();
    });

    test("keeps every screen within the phone viewport and opens the sidebar with メニュー", async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await signInAsTenantOwner(page);
      await expect(
        page.getByRole("button", { name: "メニュー" }),
      ).toBeVisible();
      const links = [
        "ダッシュボード",
        "相談",
        "相談の履歴",
        "判断の事例",
        "判断軸",
        "資料",
        "利用者",
        "組織",
        "ロール",
        "設定",
      ];
      for (const linkName of links) {
        await page.getByRole("button", { name: "メニュー" }).click();
        await page.getByRole("link", { name: linkName, exact: true }).click();
        await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
      }
    });
  });
