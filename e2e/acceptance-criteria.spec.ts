import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { type Page, expect as playwrightExpect, test } from "@playwright/test";
import { submitLogin, submitLoginToDashboard } from "./session-login";
import { rowWithCell } from "./table-row";
import { clickAndExpectResponse } from "./write-response";

const expect = playwrightExpect.configure({ timeout: 1000 });

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const csv = Buffer.from("x,y\n1,2\n2,3\n", "utf8");
const seedCases = JSON.parse(
  readFileSync("data/seed/judgment-cases.json", "utf8"),
) as { decision: string }[];

async function signInAsSuperAdmin(page: Page) {
  await page.goto("/login");
  await submitLoginToDashboard(page, superAdmin.email, superAdmin.password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function navigateToScreen(page: Page, title: string) {
  const menu = page.getByRole("button", { name: "メニュー" });
  if (await menu.isVisible()) await menu.click();
  const dataResponsePaths: Record<string, string[]> = {
    ダッシュボード: ["/api/dashboard"],
    利用者: [
      "/api/users?",
      "/api/roles",
      "/api/organizations",
      "/api/session",
      "/api/tenants",
    ],
    組織: ["/api/organizations", "/api/session"],
    相談: ["/api/organizations"],
    判断の事例: [
      "/api/organizations",
      "/api/judgment-criteria",
      "/api/judgment-cases?",
    ],
    設定: ["/api/users?", "/api/tenant-settings"],
    テナント: ["/api/tenants"],
  };
  const dataResponses = (dataResponsePaths[title] ?? ["/api/"]).map((path) =>
    page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        response.url().includes(path) &&
        response.ok(),
    ),
  );
  await page.getByRole("link", { name: title, exact: true }).click();
  await Promise.all(dataResponses);
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}

async function createC9Role(page: Page, roleName: string) {
  await navigateToScreen(page, "ロール");
  await page.getByRole("button", { name: "ロールを作成" }).click();
  const dialog = page.getByRole("dialog", { name: "ロールを作成" });
  await dialog.getByLabel("ロール名").fill(roleName);
  await clickAndExpectResponse(
    page,
    dialog.getByRole("button", { name: "作成", exact: true }),
    "POST",
    /^\/api\/roles$/,
    201,
  );
  await page
    .getByRole("dialog", { name: "ロールを作成" })
    .getByRole("button", { name: "閉じる" })
    .click();
  await rowWithCell(page, roleName).getByRole("link", { name: "編集" }).click();
  for (const permission of [
    "相談",
    "判断の記録",
    "判断軸の閲覧",
    "判断の事例の閲覧",
  ])
    await page.getByLabel(permission, { exact: true }).check();
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "保存" }),
    "PUT",
    /^\/api\/roles\/[^/]+$/,
    200,
  );
}

async function assertHeadingIcon(page: Page, regionName: string) {
  const region = page.getByRole("region", { name: regionName });
  const heading = region.getByRole("heading", {
    name: new RegExp(`^${regionName}(?: （.*）)?$`),
  });
  await expect(heading).toHaveCount(1);
  await expect(heading.locator("svg[aria-hidden='true']")).toHaveCount(1);
}

test("C1 card titles are icon-bearing headings with the title as accessible name", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "相談");
  await assertHeadingIcon(page, "状況");
  await assertHeadingIcon(page, "似た判断の事例");
  await page.getByRole("textbox", { name: "状況" }).fill("C1 の確認相談");
  const consultationResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      /\/api\/consultations\/[^/]+$/.test(response.url()) &&
      response.ok(),
  );
  const sessionLoaded = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === "/api/session" &&
      response.ok(),
  );
  const organizationsLoaded = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === "/api/organizations" &&
      response.ok(),
  );
  await page.getByRole("button", { name: "相談する" }).click();
  await consultationResponse;
  await sessionLoaded;
  await organizationsLoaded;
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
  for (const card of ["状況", "判断の記録", "似た判断の事例"])
    await assertHeadingIcon(page, card);
  await expect(
    page.getByText("似た判断の事例はありません", { exact: true }),
  ).toBeVisible();

  const screenCards: Record<string, string[]> = {
    ダッシュボード: ["組織ごとの判断の事例"],
    利用者: ["CSV の取り込み", "テナントの Owner"],
    組織: ["CSV の取り込み", "取り込みの結果"],
    設定: ["利用者", "テナントのログイン"],
    テナント: ["テナントの作成"],
  };
  for (const [screen, cards] of Object.entries(screenCards)) {
    await navigateToScreen(page, screen);
    for (const card of cards) await assertHeadingIcon(page, card);
  }
  await navigateToScreen(page, "判断の事例");
  await page
    .locator(".cards.cols2 > *")
    .first()
    .getByRole("link", { name: "詳細", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "判断の事例", exact: true }),
  ).toBeVisible();
  for (const card of ["内容", "資料"]) await assertHeadingIcon(page, card);
});

test("consultation results show similarity and all source fields", async ({
  page,
}) => {
  await page.route("**/api/consultations", async (route) => {
    if (route.request().method() === "POST")
      await route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "consultation-contract" }),
      });
    else await route.continue();
  });
  await page.route(
    "**/api/consultations/consultation-contract",
    async (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: "consultation-contract",
          situation: "制御値が不安定",
          createdAt: "2026-12-01T00:00:00Z",
          askedBy: { id: "user-1", name: "管理者" },
          judgmentCases: [
            {
              id: "case-1",
              situation: "測定値が不安定",
              decision: "再測定する",
              reason: "入力を確認する",
              criteria: [{ id: "criterion-1", name: "安全性" }],
              decidedOn: "2026-11-30",
              similarity: "同じ入力の不安定さ",
              citation: {
                quote: "原文の引用",
                url: "https://example.test/source",
              },
              deciders: [],
            },
          ],
          recordedJudgment: null,
        }),
      }),
  );
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "相談");
  await page.getByRole("textbox", { name: "状況" }).fill("制御値が不安定");
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    201,
  );
  await expect(page.getByText("似ている点", { exact: true })).toBeVisible();
  for (const label of [
    "状況",
    "判断",
    "理由",
    "判断軸",
    "原文の引用",
    "出所",
    "日付",
  ])
    await expect(page.getByText(label, { exact: true }).last()).toBeVisible();
  await expect(
    page.getByText("同じ入力の不安定さ", { exact: true }),
  ).toBeVisible();
});

function attachmentsLoaded(page: Page, count: number): Promise<void> {
  let loaded = 0;
  return new Promise<void>((resolve) => {
    page.on("response", (response) => {
      if (
        response.request().method() === "GET" &&
        new URL(response.url()).pathname.startsWith("/api/attachments/") &&
        response.ok() &&
        ++loaded === count
      )
        resolve();
    });
  });
}

test("demo consultation uses the local stub and renders the CSV chart contract", async ({
  page,
}) => {
  const question = readFileSync("data/demo/question.txt", "utf8").trim();
  const recordedAnswer = JSON.parse(
    readFileSync("data/demo/recorded-answer.json", "utf8"),
  ) as { matches: { similarity: string }[] };
  const judgmentCases = JSON.parse(
    readFileSync("data/seed/judgment-cases.json", "utf8"),
  ) as { decision: string; sourceUrl: string }[];
  const csvText = readFileSync("data/demo/build-minutes-before.csv", "utf8");
  const [csvHeader] = csvText.trim().split("\n");
  const [xAxisName, ...seriesNames] = csvHeader.split(",");
  const image = readFileSync("data/demo/build-minutes-before.png");
  const csv = readFileSync("data/demo/build-minutes-before.csv");

  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "相談");
  await page.getByRole("textbox", { name: "状況" }).fill(question);
  await page.getByLabel("添付資料").setInputFiles([
    { name: "build-minutes-before.png", mimeType: "image/png", buffer: image },
    { name: "build-minutes-before.csv", mimeType: "text/csv", buffer: csv },
  ]);
  const consultationResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      /\/api\/consultations\/[^/]+$/.test(response.url()) &&
      response.ok(),
  );
  const firstAttachments = attachmentsLoaded(page, 2);
  await page.getByRole("button", { name: "相談する" }).click();
  await consultationResponse;
  await firstAttachments;
  await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
  await expect(
    page.getByText(recordedAnswer.matches[0].similarity, { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(judgmentCases[6].decision, { exact: true }),
  ).toBeVisible();
  const resultCase = page
    .getByRole("region", { name: "似た判断の事例" })
    .locator(".item.case");
  await expect(resultCase).toHaveCount(1);
  await expect(resultCase.getByRole("link", { name: "詳細" })).toHaveAttribute(
    "href",
    /\/judgment-cases\//,
  );
  await expect(
    resultCase.getByRole("link", { name: "原文を開く" }),
  ).toHaveAttribute("href", judgmentCases[6].sourceUrl);

  const chart = page.getByRole("img", { name: /折れ線/ });
  await expect(chart.getByText(xAxisName, { exact: true })).toBeVisible();
  await expect(chart.getByText("値（分）", { exact: true })).toBeVisible();
  const chartLegend = page.locator(".chart-legend");
  for (const seriesName of seriesNames)
    await expect(
      chartLegend.getByText(seriesName, { exact: true }),
    ).toBeVisible();

  await page.getByRole("link", { name: "相談の履歴" }).click();
  const consultation = page.getByRole("row", { name: new RegExp(question) });
  await expect(consultation).toBeVisible();
  const consultationLink = consultation.getByRole("link");
  const consultationHref = await consultationLink.getAttribute("href");
  const historyConsultationResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === `/api${consultationHref}` &&
      response.ok(),
  );
  await consultationLink.click();
  await historyConsultationResponse;
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
  await expect(
    page.getByText(recordedAnswer.matches[0].similarity, { exact: true }),
  ).toBeVisible();
  const historyCase = page
    .getByRole("region", { name: "似た判断の事例" })
    .locator(".item.case");
  await expect(historyCase).toHaveCount(1);
  await expect(historyCase.getByRole("link", { name: "詳細" })).toHaveAttribute(
    "href",
    /\/judgment-cases\//,
  );
  await expect(
    historyCase.getByRole("link", { name: "原文を開く" }),
  ).toHaveAttribute("href", judgmentCases[6].sourceUrl);
});

test("non-400 consultation failure keeps input and shows retry guidance", async ({
  page,
}) => {
  await page.route("**/api/consultations", async (route) => {
    if (route.request().method() === "POST")
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({ error: "Service Unavailable" }),
      });
    else await route.continue();
  });
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "相談");
  await page.getByRole("textbox", { name: "状況" }).fill("再試行が必要な相談");
  await page
    .getByLabel("添付資料")
    .setInputFiles({ name: "values.csv", mimeType: "text/csv", buffer: csv });
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    503,
  );
  await expect(
    page.getByText(
      "相談を送れませんでした。もう一度「相談する」を押してください。",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(page.getByRole("textbox", { name: "状況" })).toHaveValue(
    "再試行が必要な相談",
  );
  await expect(page.getByText("values.csv", { exact: true })).toBeVisible();
});

test("C2 search magnifiers fit before the input text start", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  for (const screen of ["判断の事例", "判断軸", "利用者", "組織"]) {
    await navigateToScreen(page, screen);
    const input = page.getByPlaceholder("検索");
    await expect(input).toBeVisible();
    const inputBox = await input.boundingBox();
    const iconBox = await input
      .locator("..")
      .locator("svg[aria-hidden='true']")
      .first()
      .boundingBox();
    if (!inputBox || !iconBox)
      throw new Error("search input and icon must have bounding boxes");
    const paddingLeft = await input.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).paddingLeft),
    );
    expect(iconBox.width).toBeLessThanOrEqual(20);
    expect(iconBox.x + iconBox.width).toBeLessThan(inputBox.x + paddingLeft);
  }
});

test("C3 organization and tenant cards have a visible vertical gap", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "組織");
  const organizationSearch = page.getByPlaceholder("検索");
  const organizationCard = page.getByRole("region", { name: "取り込みの結果" });
  const organizationSearchBox = await organizationSearch.boundingBox();
  const organizationCardBox = await organizationCard.boundingBox();
  if (!organizationSearchBox || !organizationCardBox)
    throw new Error("organization layout boxes are required");
  expect(organizationSearchBox.y).toBeGreaterThanOrEqual(
    organizationCardBox.y + organizationCardBox.height + 8,
  );

  await navigateToScreen(page, "テナント");
  const tenantCreate = page.getByRole("region", { name: "テナントの作成" });
  const tenantTable = page.getByRole("table");
  const tenantCount = page.getByText(/^\d+ 件$/, { exact: true });
  const tenantCreateBox = await tenantCreate.boundingBox();
  const tenantTableBox = await tenantTable.boundingBox();
  const tenantCountBox = await tenantCount.boundingBox();
  if (!tenantCreateBox || !tenantTableBox || !tenantCountBox)
    throw new Error("tenant layout boxes are required");
  const tenantListBottom = Math.max(
    tenantTableBox.y + tenantTableBox.height,
    tenantCountBox.y + tenantCountBox.height,
  );
  expect(tenantCreateBox.y).toBeGreaterThanOrEqual(tenantListBottom + 8);
});

test("C4 selected consultation files show separated name and size without overflow", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "相談");
  const fileInput = page.getByLabel("添付資料");
  await fileInput.setInputFiles({
    name: "契約資料.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("a,b,c"),
  });
  const row = page.getByText("契約資料.csv", { exact: true }).locator("..");
  await expect(row).toBeVisible();
  await expect(
    row.locator("text=/\\d+(?:\\.\\d+)?\\s*(?:B|KB|MB)/"),
  ).toHaveCount(1);
  const nameBox = await row
    .getByText("契約資料.csv", { exact: true })
    .boundingBox();
  const sizeBox = await row
    .locator("text=/\\d+(?:\\.\\d+)?\\s*(?:B|KB|MB)/")
    .boundingBox();
  if (!nameBox || !sizeBox)
    throw new Error("file name and size must have bounding boxes");
  expect(sizeBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width + 4);
  await expect(
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).resolves.toBe(true);
});

test("C5 judgment case dates are displayed in list and detail", async ({
  page,
}) => {
  const seededDecision = seedCases[0].decision;
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "判断の事例");
  const listResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "GET" &&
      url.pathname === "/api/judgment-cases" &&
      url.searchParams.get("q") === seededDecision &&
      response.ok()
    );
  });
  await page.getByLabel("検索").fill(seededDecision);
  await listResponse;
  const seededCase = page
    .locator(".cards.cols2 > *")
    .filter({ hasText: seededDecision });
  await expect(seededCase).toContainText(/202[0-9]-[0-9]{2}-[0-9]{2}/);
  const detailResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      /\/api\/judgment-cases\/[^/]+$/.test(response.url()) &&
      response.ok(),
  );
  await seededCase.getByRole("link", { name: "詳細", exact: true }).click();
  await detailResponse;
  await expect(
    page.getByRole("heading", { name: "判断の事例", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("日付", { exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(
    /202[0-9]-[0-9]{2}-[0-9]{2}/,
  );
});

test("C6 detail organization does not repeat an identical decider name", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  const organizationName = "同名組織C6";
  const userEmail = "same-name-c6@example.test";
  await navigateToScreen(page, "組織");
  await page.getByRole("button", { name: "追加", exact: true }).click();
  const organizationDialog = page.getByRole("dialog");
  await organizationDialog.getByLabel("組織名").fill(organizationName);
  await organizationDialog
    .getByRole("button", { name: "追加", exact: true })
    .click();
  await navigateToScreen(page, "利用者");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const userDialog = page.getByRole("dialog", { name: "利用者を発行" });
  await userDialog.getByLabel("メールアドレス").fill(userEmail);
  await userDialog.getByLabel("名前").fill(organizationName);
  await userDialog.getByLabel("パスワード").fill("same-name-c6-password");
  await userDialog
    .getByRole("group", { name: "ロール" })
    .getByLabel("Owner")
    .check();
  await userDialog
    .getByRole("group", { name: "所属組織" })
    .getByLabel(organizationName)
    .check();
  await userDialog
    .getByRole("group", { name: "閲覧できる組織" })
    .getByLabel(organizationName)
    .check();
  await userDialog.getByRole("button", { name: "発行", exact: true }).click();
  await signOut(page);
  await submitLogin(page, userEmail, "same-name-c6-password");
  await navigateToScreen(page, "相談");
  await page
    .getByRole("textbox", { name: "状況" })
    .fill("同名組織の判断を記録する相談C6");
  await page.getByLabel("組織").selectOption({ label: organizationName });
  await page.getByRole("button", { name: "相談する" }).click();
  await page
    .getByRole("textbox", { name: "判断", exact: true })
    .fill("同名組織の判断C6");
  await page
    .getByRole("textbox", { name: "理由", exact: true })
    .fill("同名組織の理由C6");
  await page
    .getByRole("textbox", { name: "判断軸を追加", exact: true })
    .fill("同名組織の軸C6");
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "判断を記録" }),
    "PUT",
    /^\/api\/consultations\/[^/]+\/judgment$/,
    200,
  );
  await expect(page.getByText("記録しました", { exact: true })).toBeVisible();
  await navigateToScreen(page, "判断の事例");
  await page.getByLabel("検索").fill("同名組織の判断C6");
  const recordedCase = page
    .locator(".cards.cols2 > *")
    .filter({ hasText: "同名組織の判断C6" });
  const caseDetailResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      /\/api\/judgment-cases\/[^/]+$/.test(new URL(response.url()).pathname) &&
      response.ok(),
  );
  await recordedCase.getByRole("link", { name: "詳細", exact: true }).click();
  await caseDetailResponse;
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
  const organizationRow = page
    .getByRole("main")
    .getByText("組織", { exact: true })
    .locator("..");
  await expect(organizationRow).toBeVisible();
  await expect(organizationRow).not.toContainText(
    `${organizationName}（${organizationName}）`,
  );
});

test("C7 settings shows SuperAdmin in the role field", async ({ page }) => {
  await signInAsSuperAdmin(page);
  await navigateToScreen(page, "設定");
  await expect(page.getByLabel("ロール")).toHaveValue("SuperAdmin");
});

test("C8 tenant and role search boxes filter rows by name", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  for (const screen of ["テナント", "ロール"]) {
    await navigateToScreen(page, screen);
    const search = page.getByPlaceholder("検索");
    await expect(search).toBeVisible();
    const rows = page.locator("table tbody tr, .list > *");
    const before = await rows.count();
    await search.fill("存在しない名前");
    await expect(rows).toHaveCount(0);
    expect(before).toBeGreaterThan(0);
  }
});

test("C9 judgment case detail shows attached CSV columns and line chart", async ({
  page,
}) => {
  await signInAsSuperAdmin(page);
  const suffix = randomUUID().slice(0, 8);
  const memberEmail = `acceptance-c9-member-${suffix}@example.test`;
  const roleName = `C9判断記録E2E-${suffix}`;
  const memberPassword = process.env.E2E_PASSWORD ?? "local-e2e-password";
  const organizationName = `C9組織E2E-${suffix}`;
  await navigateToScreen(page, "組織");
  await page.getByRole("button", { name: "追加", exact: true }).click();
  const organizationDialog = page.getByRole("dialog");
  await organizationDialog.getByLabel("組織名").fill(organizationName);
  await organizationDialog
    .getByRole("button", { name: "追加", exact: true })
    .click();
  await createC9Role(page, roleName);
  await navigateToScreen(page, "利用者");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const memberDialog = page.getByRole("dialog", { name: "利用者を発行" });
  await memberDialog.getByLabel("メールアドレス").fill(memberEmail);
  await memberDialog.getByLabel("名前").fill(`C9判断記録者E2E-${suffix}`);
  await memberDialog.getByLabel("パスワード").fill(memberPassword);
  await memberDialog
    .getByRole("group", { name: "ロール" })
    .getByLabel(roleName)
    .check();
  await memberDialog
    .getByRole("group", { name: "所属組織" })
    .getByLabel(organizationName)
    .check();
  await memberDialog
    .getByRole("group", { name: "閲覧できる組織" })
    .getByLabel(organizationName)
    .check();
  await clickAndExpectResponse(
    page,
    memberDialog.getByRole("button", { name: "発行", exact: true }),
    "POST",
    /^\/api\/users$/,
    201,
  );
  await signOut(page);
  await submitLogin(page, memberEmail, memberPassword);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  await navigateToScreen(page, "相談");
  await page.getByRole("textbox", { name: "状況" }).fill("C9専用添付相談");
  await page.locator('input[type="file"]').setInputFiles([
    { name: "one-pixel.png", mimeType: "image/png", buffer: png },
    { name: "values.csv", mimeType: "text/csv", buffer: csv },
  ]);
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    201,
  );
  await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
  await page
    .getByRole("textbox", { name: "判断", exact: true })
    .fill("C9専用判断ケース");
  await page
    .getByRole("textbox", { name: "理由", exact: true })
    .fill("C9専用判断理由");
  await page.getByRole("textbox", { name: "判断軸を追加" }).fill("C9判断軸E2E");
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "判断を記録" }),
    "PUT",
    /^\/api\/consultations\/[^/]+\/judgment$/,
    200,
  );
  await expect(page.getByText("記録しました", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "相談の履歴" }).click();
  await page.getByRole("link", { name: "判断の事例" }).first().click();
  const recordedCase = page
    .locator(".cards.cols2 > *")
    .filter({ hasText: "C9専用判断ケース" });
  const caseDetail = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      /\/api\/judgment-cases\/[^/]+$/.test(new URL(response.url()).pathname) &&
      response.ok(),
  );
  const attachment = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname.startsWith("/api/attachments/") &&
      response.ok(),
  );
  await recordedCase.getByRole("link", { name: "詳細", exact: true }).click();
  await caseDetail;
  await attachment;
  await expect(page).toHaveURL(/\/judgment-cases\/[^/]+$/);
  await expect(page.locator('img[src^="/api/attachments/"]')).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "x" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "y" })).toBeVisible();
  await expect(
    page.locator('svg[aria-label*="折れ線"], [role="img"]').first(),
  ).toBeVisible();
});
