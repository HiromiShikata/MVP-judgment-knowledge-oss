import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { setDocumentExtractionFeatureFlag } from "./feature-flags";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";
import { clickAndExpectResponse } from "./write-response";

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const tenantOwner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const member = {
  email: "mvp-member@example.test",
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
const organizationName = "sample-voice-memo-app";
const dedicatedOrganizationName = "MVP記録組織E2E";
const targetCase = seedCases.find((item) =>
  item.situation.startsWith("CI の依存取得"),
);
if (!targetCase) throw new Error("no seed case for the target situation");
const firstSituation = targetCase.situation;
const firstDecision = targetCase.decision;
const recordedDecision = "深海郵便局の青い鍵を木曜だけ保管する。";
const recordedReason = "月面温室の紫色の記録札を雨季だけ別棚へ移す。";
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
const organizationCriteria = [
  ...new Set(
    seedCases
      .filter((item) => item.organization === organizationName)
      .flatMap((item) => item.criteria),
  ),
];

test.beforeAll(() => setDocumentExtractionFeatureFlag());
const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function openLogin(page: Page) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}

async function login(page: Page, email: string, password: string) {
  await submitLogin(page, email, password);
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
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}

async function createMemberRole(page: Page) {
  await page.getByRole("link", { name: "ロール" }).click();
  await page.getByRole("button", { name: "ロールを作成" }).click();
  const dialog = page.getByRole("dialog", { name: "ロールを作成" });
  await dialog.getByLabel("ロール名").fill("MVP判断記録E2E");
  await dialog.getByRole("button", { name: "作成", exact: true }).click();
  await page
    .getByRole("dialog", { name: "ロールを作成" })
    .getByRole("button", { name: "閉じる" })
    .click();
  await rowWithCell(page, "MVP判断記録E2E")
    .getByRole("link", { name: "編集" })
    .click();
  for (const permission of [
    "相談",
    "判断の記録",
    "判断軸の閲覧",
    "判断の事例の閲覧",
  ])
    await page.getByLabel(permission, { exact: true }).check();
  await page.getByRole("button", { name: "保存" }).click();
}

async function createOrganization(page: Page, name: string) {
  await page.getByRole("link", { name: "組織", exact: true }).click();
  await page.getByRole("button", { name: "追加", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("組織名").fill(name);
  await dialog.getByRole("button", { name: "追加", exact: true }).click();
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
  await dialog
    .getByRole("group", { name: "所属組織" })
    .getByLabel(dedicatedOrganizationName)
    .check();
  await dialog
    .getByRole("group", { name: "閲覧できる組織" })
    .getByLabel(dedicatedOrganizationName)
    .check();
  await clickAndExpectResponse(
    page,
    dialog.getByRole("button", { name: "発行", exact: true }),
    "POST",
    /^\/api\/users$/,
    201,
  );
  await page.getByRole("tab", { name: "招待中" }).click();
  await expect(rowWithCell(page, input.name)).toBeVisible();
}

test.describe
  .serial("判断ナレッジ MVP stories", () => {
    test("logs in and follows dashboard counts to their lists", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await expect(
        page.getByText("所有者 架空", { exact: true }),
      ).toBeVisible();
      const caseCountLink = page.getByRole("link", {
        name: /^判断の事例 \d+$/,
      });
      const criterionCountLink = page.getByRole("link", {
        name: /^判断軸 \d+$/,
      });
      const documentCountLink = page.getByRole("link", {
        name: /^抽出済みの資料 \d+$/,
      });
      for (const [link, minimum] of [
        [caseCountLink, caseCount],
        [criterionCountLink, criterionCount],
        [documentCountLink, documentCount],
      ] as const) {
        await expect(link).toBeVisible();
        expect(
          Number((await link.innerText()).match(/\d+/)?.[0]),
        ).toBeGreaterThanOrEqual(minimum);
      }

      const displayedCaseCount = Number(
        (await caseCountLink.innerText()).match(/\d+/)?.[0],
      );
      await caseCountLink.click();
      await expect(page).toHaveURL(/\/judgment-cases$/);
      await expect(
        page.getByRole("heading", { name: "判断の事例" }),
      ).toBeVisible();
      await expect(page.locator(".cards.cols2 > *")).toHaveCount(
        displayedCaseCount,
      );
      await page.goBack();
      await page
        .getByRole("region", { name: "組織ごとの判断の事例" })
        .getByRole("link")
        .first()
        .click();
      await expect(page).toHaveURL(/\/judgment-cases\?organization=/);
      await page.goBack();
      await criterionCountLink.click();
      await expect(page).toHaveURL(/\/judgment-criteria/);
      await expect(page.getByRole("heading", { name: "判断軸" })).toBeVisible();
    });

    test("consults, cites a similar case, records judgment, and sees the new case in history", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await createOrganization(page, dedicatedOrganizationName);
      await createMemberRole(page);
      await issueUser(page, {
        email: member.email,
        name: "代理 花子",
        role: "MVP判断記録E2E",
        password: member.password,
      });
      await signOut(page);
      await login(page, member.email, member.password);
      await page.getByRole("link", { name: "相談", exact: true }).click();
      await page.getByRole("textbox", { name: "状況" }).fill(firstSituation);
      await page.getByLabel("組織").selectOption({ label: organizationName });
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "相談する" }),
        "POST",
        /^\/api\/consultations$/,
        201,
      );
      await expect(
        page.getByRole("heading", { name: "似た判断の事例" }),
      ).toBeVisible();
      const similarCase = page
        .getByRole("region", { name: "似た判断の事例" })
        .locator(".item.case")
        .filter({ hasText: firstDecision });
      await expect(
        similarCase.getByText(firstDecision, { exact: true }),
      ).toBeVisible();
      await expect(
        similarCase.getByRole("link", { name: "詳細", exact: true }),
      ).toBeVisible();
      await page
        .getByRole("textbox", { name: "判断", exact: true })
        .fill(recordedDecision);
      await page
        .getByRole("textbox", { name: "理由", exact: true })
        .fill(recordedReason);
      await page
        .getByRole("region", { name: "判断の記録" })
        .getByRole("combobox", { name: "組織" })
        .selectOption({ label: dedicatedOrganizationName });
      await page
        .getByRole("group", { name: "判断軸" })
        .getByRole("checkbox", { name: "重複抑制", exact: true })
        .check();
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "判断を記録" }),
        "PUT",
        /^\/api\/consultations\/[^/]+\/judgment$/,
        200,
      );
      await expect(
        page.getByText("記録しました", { exact: true }),
      ).toBeVisible();
      await page.getByRole("link", { name: "相談の履歴" }).click();
      const consultationRow = page
        .getByRole("row")
        .filter({ hasText: firstSituation });
      await expect(
        consultationRow.getByText("記録済み", { exact: true }),
      ).toBeVisible();
      await page.getByRole("tab", { name: "組織の相談" }).click();
      await expect(
        consultationRow.getByText("代理 花子", { exact: true }),
      ).toBeVisible();
      await page.getByRole("link", { name: "判断の事例" }).first().click();
      await page
        .getByLabel("組織")
        .selectOption({ label: dedicatedOrganizationName });
      await expect(page.locator(".cards.cols2 > *")).toHaveCount(1);
      await expect(
        page.locator(".cards.cols2 > *").filter({ hasText: recordedDecision }),
      ).toHaveCount(1);
      await expect(page.getByText(recordedReason, { exact: true })).toHaveCount(
        1,
      );
      await page.getByLabel("組織").selectOption({ label: "組織: すべて" });
      await expect(
        page.getByText(recordedDecision, { exact: true }),
      ).toBeVisible();
    });

    test("filters case list, opens detail, and filters criteria", async ({
      page,
    }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "判断の事例" }).first().click();
      await expect(page.getByLabel("組織").locator("option")).toContainText([
        "組織: すべて",
        organizationName,
      ]);
      await page.getByLabel("組織").selectOption({ label: organizationName });
      const organizationCards = page.locator(".cards.cols2 > *");
      await expect(organizationCards).toHaveCount(organizationCaseCount);
      for (const card of await organizationCards.all()) {
        const cardText = await card.innerText();
        const cardCase = seedCases.find((item) =>
          cardText.includes(item.decision),
        );
        expect(cardCase).toBeDefined();
        expect(cardCase?.organization).toBe(organizationName);
        for (const criterion of cardCase?.criteria ?? [])
          expect(cardText).toContain(criterion);
      }
      const criteriaResponse = page.waitForResponse(
        (response) =>
          response.request().method() === "GET" &&
          new URL(response.url()).pathname === "/api/judgment-criteria" &&
          response.ok(),
      );
      await page.getByRole("link", { name: "判断軸" }).click();
      await criteriaResponse;
      await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(
        0,
      );
      await expect(page.getByLabel("組織").locator("option")).toContainText([
        "組織: すべて",
        organizationName,
      ]);
      await page.getByLabel("組織").selectOption({ label: organizationName });
      const organizationCriterionRows = page.locator("table tbody tr");
      await expect(organizationCriterionRows).toHaveCount(
        organizationCriteria.length,
      );
      for (const row of await organizationCriterionRows.all())
        expect(organizationCriteria).toContain(
          await row.locator("td").first().innerText(),
        );
      await page.getByLabel("組織").selectOption({ label: "組織: すべて" });
      await page.getByLabel("検索").fill(targetCriterion);
      await expect(
        page.getByText(targetCriterion, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("row", {
          name: new RegExp(
            `^${escapeRegExp(targetCriterion)} .* ${targetCriterionCount}$`,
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
      await clickAndExpectResponse(
        page,
        dialog.getByRole("button", { name: "登録", exact: true }),
        "POST",
        /^\/api\/documents$/,
        201,
      );
      await expect(
        page.getByText("E2E URL資料", { exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("row", {
          name: /E2E URL資料 .*確認待ち/,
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
      await page.getByRole("button", { name: "ロールを作成" }).click();
      await page
        .getByRole("dialog", { name: "ロールを作成" })
        .getByLabel("ロール名")
        .fill("事例閲覧E2E");
      await page.getByRole("button", { name: "作成", exact: true }).click();
      await page
        .getByRole("dialog", { name: "ロールを作成" })
        .getByRole("button", { name: "閉じる" })
        .click();
      await rowWithCell(page, "事例閲覧E2E")
        .getByRole("link", { name: "編集" })
        .click();
      await page.getByLabel("判断の事例の閲覧").check();
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "保存" }),
        "PUT",
        /^\/api\/roles\/[^/]+$/,
        200,
      );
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
      await expect(
        page.getByText("この画面を開く権限がありません", { exact: true }),
      ).toBeVisible();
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
      await clickAndExpectResponse(
        page,
        organizationDialog.getByRole("button", { name: "追加", exact: true }),
        "POST",
        /^\/api\/organizations$/,
        201,
      );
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
      await page.getByRole("tab", { name: "招待中" }).click();
      await expect(rowWithCell(page, "CSV 利用者")).toBeVisible();
      await expect(
        page.getByText("保存しました", { exact: true }),
      ).toBeVisible();
    });

    test("updates tenant settings and own display name", async ({ page }) => {
      await signInAsTenantOwner(page);
      await page.getByRole("link", { name: "設定" }).click();
      await page.getByLabel("氏名").fill("管理者 E2E");
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "保存", exact: true }).first(),
        "PUT",
        /^\/api\/me$/,
        200,
      );
      await page.reload();
      await expect(
        page.getByRole("banner").getByText("管理者 E2E", { exact: true }),
      ).toBeVisible();
      await page.getByLabel("パスワード").check();
      await page.getByLabel("許可するメールドメイン").fill("example.test");
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "設定を保存" }),
        "PUT",
        /^\/api\/tenant-settings$/,
        200,
      );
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
      await clickAndExpectResponse(
        page,
        page.getByRole("button", { name: "作成" }),
        "POST",
        /^\/api\/tenants$/,
        201,
      );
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
