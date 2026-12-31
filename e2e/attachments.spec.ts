import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";
import { clickAndExpectResponse } from "./write-response";

const tenantOwner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
function attachmentFixtureNames() {
  const suffix = randomUUID().slice(0, 8);
  return {
    organizationName: `添付判断組織E2E-${suffix}`,
    roleName: `添付判断記録E2E-${suffix}`,
    memberEmail: `attachments-member-${suffix}@example.test`,
    memberName: `添付判断記録者E2E-${suffix}`,
    memberPassword: process.env.E2E_PASSWORD ?? "local-e2e-password",
  };
}
type AttachmentFixtureNames = ReturnType<typeof attachmentFixtureNames>;
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const csv = Buffer.from("x,y\n1,2\n2,3\n", "utf8");
const gif = Buffer.from("GIF89a000000000000000000000000", "ascii");

async function signInAsTenantOwner(page: Page) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
  await submitLogin(page, tenantOwner.email, tenantOwner.password);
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

async function createMemberRole(page: Page, roleName: string) {
  await page.getByRole("link", { name: "ロール" }).click();
  await page.getByRole("button", { name: "ロールを作成" }).click();
  const dialog = page.getByRole("dialog", { name: "ロールを作成" });
  await dialog.getByLabel("ロール名").fill(roleName);
  await dialog.getByRole("button", { name: "作成", exact: true }).click();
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
  await page.getByRole("button", { name: "保存" }).click();
}

async function createOrganization(page: Page, name: string) {
  await page.getByRole("link", { name: "組織", exact: true }).click();
  await page.getByRole("button", { name: "追加", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("組織名").fill(name);
  await dialog.getByRole("button", { name: "追加", exact: true }).click();
}

async function issueMember(page: Page, names: AttachmentFixtureNames) {
  await page.getByRole("link", { name: "利用者" }).click();
  await expect(page.getByRole("heading", { name: "利用者" })).toBeVisible();
  await page.getByRole("button", { name: "発行" }).click();
  const dialog = page.getByRole("dialog", { name: "利用者を発行" });
  await dialog.getByLabel("メールアドレス").fill(names.memberEmail);
  await dialog.getByLabel("名前").fill(names.memberName);
  await dialog.getByLabel("パスワード").fill(names.memberPassword);
  await dialog
    .getByRole("group", { name: "ロール" })
    .getByLabel(names.roleName)
    .check();
  await dialog
    .getByRole("group", { name: "所属組織" })
    .getByLabel(names.organizationName)
    .check();
  await dialog
    .getByRole("group", { name: "閲覧できる組織" })
    .getByLabel(names.organizationName)
    .check();
  await clickAndExpectResponse(
    page,
    dialog.getByRole("button", { name: "発行", exact: true }),
    "POST",
    /^\/api\/users$/,
    201,
  );
  await page.getByRole("tab", { name: "招待中" }).click();
  await expect(rowWithCell(page, names.memberName)).toBeVisible();
}

async function openConsultationForm(page: Page) {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page.getByRole("heading", { name: "相談" })).toBeVisible();
  await page
    .getByRole("textbox", { name: "状況" })
    .fill("添付ファイルの E2E 相談");
}

async function setAttachmentFiles(page: Page) {
  const input = page.locator('input[type="file"]');
  await expect(input).toHaveAttribute("multiple", "");
  await expect(input).toHaveAttribute(
    "accept",
    /image\/png.*image\/jpeg.*image\/webp.*\.csv/,
  );
  await input.setInputFiles([
    { name: "one-pixel.png", mimeType: "image/png", buffer: png },
    { name: "values.csv", mimeType: "text/csv", buffer: csv },
  ]);
}

test.describe("consultation attachments", () => {
  test("shows an image, CSV table, and line chart on the consultation result and history", async ({
    page,
  }) => {
    await signInAsTenantOwner(page);
    await openConsultationForm(page);
    await setAttachmentFiles(page);
    await clickAndExpectResponse(
      page,
      page.getByRole("button", { name: "相談する" }),
      "POST",
      /^\/api\/consultations$/,
      201,
    );
    await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
    await expect(page.locator('img[src^="/api/attachments/"]')).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "x" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "y" })).toBeVisible();
    const resultChart = page
      .locator('svg[aria-label*="折れ線"], [role="img"]')
      .first();
    await expect(resultChart).toBeVisible();
    const resultChartLines = resultChart.locator(".chart-line");
    await expect(resultChartLines).not.toHaveCount(0);
    expect(
      await resultChartLines.evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).fill),
      ),
    ).toEqual(["none"]);
    await page.getByRole("link", { name: "相談の履歴" }).click();
    const consultation = page.getByRole("row", {
      name: /添付ファイルの E2E 相談/,
    });
    await expect(consultation).toBeVisible();
    await consultation.getByRole("link").click();
    await expect(page.locator('img[src^="/api/attachments/"]')).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "x" })).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "y" })).toBeVisible();
    const historyChart = page
      .locator('svg[aria-label*="折れ線"], [role="img"]')
      .first();
    await expect(historyChart).toBeVisible();
    const historyChartLines = historyChart.locator(".chart-line");
    await expect(historyChartLines).not.toHaveCount(0);
    expect(
      await historyChartLines.evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).fill),
      ),
    ).toEqual(["none"]);
  });

  test("shows the image on the judgment case detail after recording a judgment", async ({
    page,
  }) => {
    await signInAsTenantOwner(page);
    const names = attachmentFixtureNames();
    await createOrganization(page, names.organizationName);
    await createMemberRole(page, names.roleName);
    await issueMember(page, names);
    await signOut(page);
    await submitLogin(page, names.memberEmail, names.memberPassword);
    await expect(
      page.getByRole("heading", { name: "ダッシュボード" }),
    ).toBeVisible();
    await openConsultationForm(page);
    await setAttachmentFiles(page);
    await clickAndExpectResponse(
      page,
      page.getByRole("button", { name: "相談する" }),
      "POST",
      /^\/api\/consultations$/,
      201,
    );
    await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
    await expect(
      page.getByRole("textbox", { name: "判断", exact: true }),
    ).toBeVisible();
    await page
      .getByRole("textbox", { name: "判断", exact: true })
      .fill("添付を確認して判断する");
    await page
      .getByRole("textbox", { name: "理由", exact: true })
      .fill("添付の内容を根拠にする");
    await page
      .getByRole("textbox", { name: "判断軸を追加" })
      .fill("添付判断軸E2E");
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
      .filter({ hasText: "添付を確認して判断する" });
    await recordedCase.getByRole("link", { name: "詳細", exact: true }).click();
    await expect(page).toHaveURL(/\/judgment-cases\/[^/]+$/);
    await expect(page.locator('img[src^="/api/attachments/"]')).toBeVisible();
  });

  test("deletes an attachment from the consultation result", async ({
    page,
  }) => {
    await signInAsTenantOwner(page);
    await openConsultationForm(page);
    await setAttachmentFiles(page);
    await clickAndExpectResponse(
      page,
      page.getByRole("button", { name: "相談する" }),
      "POST",
      /^\/api\/consultations$/,
      201,
    );
    await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
    await expect(page.locator('img[src^="/api/attachments/"]')).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await clickAndExpectResponse(
      page,
      page.getByRole("button", { name: "添付を削除" }).first(),
      "DELETE",
      /^\/api\/attachments\/[^/]+$/,
    );
    await expect(page.locator('img[src^="/api/attachments/"]')).toHaveCount(0);
  });

  test("shows similar cases for an attached consultation matching URL cases", async ({
    page,
  }) => {
    await signInAsTenantOwner(page);
    await openConsultationForm(page);
    await page
      .getByRole("textbox", { name: "状況" })
      .fill("CI の依存取得がレジストリの計画保守時間に拒否された。");
    await setAttachmentFiles(page);
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/consultations" &&
        response.ok(),
    );
    const detail = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        /\/api\/consultations\/[^/]+$/.test(new URL(response.url()).pathname) &&
        response.ok(),
    );
    await page.getByRole("button", { name: "相談する" }).click();
    await created;
    await detail;
    await expect(page).toHaveURL(/\/consultations\/[^/]+$/);
    await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "似た判断の事例" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "似た判断の事例" }).getByRole("link"),
    ).not.toHaveCount(0);
  });

  test("shows the server reason and rejects a GIF attachment", async ({
    page,
  }) => {
    await signInAsTenantOwner(page);
    await openConsultationForm(page);
    const input = page.locator('input[type="file"]');
    await expect(
      page.getByText("画像・CSV を選択", { exact: true }),
    ).toBeVisible();
    await input.setInputFiles({
      name: "rejected.gif",
      mimeType: "image/gif",
      buffer: gif,
    });
    await clickAndExpectResponse(
      page,
      page.getByRole("button", { name: "相談する" }),
      "POST",
      /^\/api\/consultations$/,
      400,
    );
    await expect(
      page.getByText("添付ファイルの種類が対応していません"),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/consultations\/new$/);
  });
});
