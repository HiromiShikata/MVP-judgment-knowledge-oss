import { expect, type Locator, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";
import { clickAndExpectResponse } from "./write-response";

test.describe.configure({ mode: "serial" });

const tenantOwner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const organizationName = "判断記録組織E2E";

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

async function signOut(page: Page) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}

async function switchUser(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await Promise.all([
    expect(
      page.getByRole("heading", { name: "設計判断ライブラリ" }),
    ).toBeVisible(),
    page.getByLabel("メール").fill(email),
  ]);
  await submitLogin(page, email, password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function createRole(page: Page, name: string, permissions: string[]) {
  await page.getByRole("link", { name: "ロール" }).click();
  await expect(page.getByRole("heading", { name: "ロール" })).toBeVisible();
  await page.getByRole("button", { name: "ロールを作成" }).click();
  const dialog = page.getByRole("dialog", { name: "ロールを作成" });
  await dialog.getByLabel("ロール名").fill(name);
  await dialog.getByRole("button", { name: "作成", exact: true }).click();
  await page
    .getByRole("dialog", { name: "ロールを作成" })
    .getByRole("button", { name: "閉じる" })
    .click();
  await rowWithCell(page, name).getByRole("link", { name: "編集" }).click();
  for (const permission of permissions) {
    await page.getByLabel(permission, { exact: permission === "相談" }).check();
  }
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
  input: {
    email: string;
    name: string;
    role: string;
    password: string;
    membership: boolean;
    viewable: boolean;
  },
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
  const organizationGroups = [
    input.membership && "所属組織",
    input.viewable && "閲覧できる組織",
  ].filter((groupName): groupName is string => Boolean(groupName));
  for (const groupName of organizationGroups)
    await dialog
      .getByRole("group", { name: groupName })
      .getByLabel(organizationName)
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

test("records a judgment for scoped users and keeps the answer and detail layouts within both viewports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openLogin(page);
  await login(page, tenantOwner.email, tenantOwner.password);
  await createOrganization(page, organizationName);
  await createRole(page, "判断記録担当E2E", [
    "相談",
    "判断の記録",
    "判断の事例の閲覧",
    "判断軸の閲覧",
  ]);
  await createRole(page, "判断閲覧担当E2E", [
    "判断の事例の閲覧",
    "判断軸の閲覧",
  ]);
  await createRole(page, "相談担当E2E", ["相談", "判断の記録"]);
  await issueUser(page, {
    email: "judgment-a@example.test",
    name: "判断記録者E2E",
    role: "判断記録担当E2E",
    password: "judgment-a-password",
    membership: true,
    viewable: true,
  });
  await issueUser(page, {
    email: "judgment-b@example.test",
    name: "判断閲覧者E2E",
    role: "判断閲覧担当E2E",
    password: "judgment-b-password",
    membership: false,
    viewable: true,
  });
  await issueUser(page, {
    email: "judgment-c@example.test",
    name: "所属なしE2E",
    role: "相談担当E2E",
    password: "judgment-c-password",
    membership: false,
    viewable: false,
  });

  await switchUser(page, "judgment-a@example.test", "judgment-a-password");
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page
    .getByRole("textbox", { name: "状況" })
    .fill("E2E 組織日付軸の相談");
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
  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard.getByLabel("組織")).toHaveValue(/.+/);
  await expect(recordCard.getByText(/\d{4}-\d{2}-\d{2}/)).toBeVisible();
  await recordCard
    .getByRole("textbox", { name: "判断", exact: true })
    .fill("E2E の判断");
  await recordCard.getByRole("textbox", { name: "理由" }).fill("E2E の理由");
  await recordCard.getByRole("textbox", { name: /判断軸/ }).fill("E2E の軸");
  await clickAndExpectResponse(
    page,
    recordCard.getByRole("button", { name: "判断を記録" }),
    "PUT",
    /^\/api\/consultations\/[^/]+\/judgment$/,
    200,
  );
  await expect(page.getByText("記録しました", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);

  await page.getByRole("button", { name: "メニュー" }).click();
  await page.getByRole("link", { name: "判断の事例" }).first().click();
  const recordedCard = page
    .locator(".cards.cols2 > *")
    .filter({ hasText: "E2E の判断" })
    .first();
  await expect(recordedCard).toContainText(organizationName);
  await expect(recordedCard).toContainText("E2E の軸");
  await recordedCard.getByRole("link", { name: "詳細", exact: true }).click();
  await expect(page.getByText("E2E の判断", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "内容" })).toContainText(
    organizationName,
  );
  await expect(page.getByText("E2E の軸", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);

  await switchUser(page, "judgment-b@example.test", "judgment-b-password");
  await page.getByRole("link", { name: "判断の事例" }).first().click();
  const recordedCardForUserB = page
    .locator(".cards.cols2 > *")
    .filter({ hasText: "E2E の判断" });
  await expect(recordedCardForUserB).toContainText(organizationName);
  await expect(recordedCardForUserB).toContainText("E2E の軸");
  const criteriaResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).pathname === "/api/judgment-criteria" &&
      response.ok(),
  );
  await page.getByRole("link", { name: "判断軸" }).click();
  await criteriaResponse;
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
  await expect(rowWithCell(page, "E2E の軸")).toContainText(/1/);

  await switchUser(page, "judgment-c@example.test", "judgment-c-password");
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page.getByRole("textbox", { name: "状況" }).fill("E2E 所属なしの相談");
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    201,
  );
  await expect(page.getByText("組織への所属", { exact: true })).toBeVisible();
  await expect(
    page.getByText("テナントの Owner", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "判断を記録" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "判断軸" })).toHaveCount(0);
});

test("shows no axis choices to a recorder without axis-view permission", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openLogin(page);
  await login(page, tenantOwner.email, tenantOwner.password);
  await createRole(page, "判断記録軸なしE2E", ["相談", "判断の記録"]);
  await issueUser(page, {
    email: "judgment-d@example.test",
    name: "判断軸なし記録者E2E",
    role: "判断記録軸なしE2E",
    password: "judgment-d-password",
    membership: true,
    viewable: true,
  });

  await signOut(page);
  await login(page, "judgment-d@example.test", "judgment-d-password");
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page
    .getByRole("textbox", { name: "状況" })
    .fill("E2E 判断軸閲覧権限なしの相談");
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

  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard).toBeVisible();
  await expect(
    recordCard.getByRole("button", { name: "判断を記録" }),
  ).toBeVisible();
  await expect(
    recordCard.getByRole("checkbox", { name: organizationName, exact: true }),
  ).toHaveCount(0);
  await expect(
    recordCard.getByRole("group", { name: "判断軸" }).getByRole("checkbox"),
  ).toHaveCount(0);
  await expect(
    recordCard.getByRole("textbox", { name: "判断軸を追加", exact: true }),
  ).toBeVisible();
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`judgment record spacing and heading style for a recorder at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await openLogin(page);
    await login(page, "judgment-a@example.test", "judgment-a-password");
    const menu = page.getByRole("button", { name: "メニュー" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("link", { name: "相談", exact: true }).click();
    await page.getByRole("textbox", { name: "状況" }).fill("試験の状況");
    await page.getByRole("button", { name: "相談する" }).click();
    await expect(
      page.getByRole("heading", { name: "似た判断の事例" }),
    ).toBeVisible();
    const recordCard = page.getByRole("region", { name: "判断の記録" });
    await expect(
      recordCard
        .getByLabel("組織")
        .locator("option", { hasText: organizationName }),
    ).toHaveCount(1);
    const organization = recordCard
      .getByLabel("組織")
      .locator("xpath=ancestor::label[1]");
    const dateRow = recordCard.locator("time").locator("xpath=..");
    const criteria = recordCard.locator("fieldset[aria-label='判断軸']");
    const addCriterion = recordCard.locator(".judgment-record-new-criterion");
    const twoColumns = recordCard.locator(".two-col");
    const measureGaps = async () => {
      const boxes = [
        await organization.boundingBox(),
        await dateRow.boundingBox(),
        await criteria.boundingBox(),
        await addCriterion.boundingBox(),
        await twoColumns.boundingBox(),
      ];
      if (boxes.some((box) => box === null))
        throw new Error("record box is missing");
      const gaps = boxes.slice(1).map((box, index) => {
        const previous = boxes[index];
        if (!previous || !box) throw new Error("record box is missing");
        return box.y - (previous.y + previous.height);
      });
      return { boxes, gaps, spread: Math.max(...gaps) - Math.min(...gaps) };
    };
    await expect
      .poll(async () => (await measureGaps()).spread, {
        message: "record card gaps did not settle",
      })
      .toBeLessThanOrEqual(1);
    const settled = await measureGaps();
    for (const gap of settled.gaps) expect(gap).toBeGreaterThanOrEqual(8);
    const headingStyle = (locator: Locator) =>
      locator.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return {
          fontSize: style.fontSize,
          color: style.color,
          fontWeight: style.fontWeight,
        };
      });
    const reference = await headingStyle(organization);
    expect(await headingStyle(criteria.locator("legend"))).toEqual(reference);
    expect(await headingStyle(twoColumns.locator("label").first())).toEqual(
      reference,
    );
    expect(await headingStyle(twoColumns.locator("label").nth(1))).toEqual(
      reference,
    );
  });
}
