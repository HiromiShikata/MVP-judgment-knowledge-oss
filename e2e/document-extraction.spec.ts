import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";

async function register(page: Page, title: string) {
  await page.goto("/login");
  await submitLogin(
    page,
    "owner@example.test",
    process.env.E2E_PASSWORD ?? "local-e2e-password",
  );
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  const menu = page.getByRole("button", { name: "メニュー" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: "資料", exact: true }).click();
  await page.getByRole("button", { name: "登録" }).click();
  const dialog = page.getByRole("dialog", { name: "資料を登録" });
  await dialog.getByLabel("資料名").fill(title);
  await dialog.getByRole("radio", { name: "URL" }).check();
  await dialog
    .getByRole("textbox", { name: "URL" })
    .fill("https://example.com/e2e-document.pdf");
  await dialog.getByRole("button", { name: "登録", exact: true }).click();
}

const documentUrl = "https://example.com/e2e-document.pdf";
const uniqueTitle = (base: string) => `${base} ${randomUUID().slice(0, 8)}`;
const extractionPost = (response: import("@playwright/test").Response) =>
  /\/api\/documents\/[^/]+\/extractions$/.test(response.url()) &&
  response.request().method() === "POST";

async function openDetail(page: Page, title: string) {
  const extraction = page.waitForResponse(extractionPost);
  await register(page, title);
  expect((await extraction).status()).toBe(200);
  await page.reload();
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toContainText("確認待ち");
  await row.getByRole("link", { name: "判断を見る" }).click();
  await expect(page).toHaveURL(/\/documents\/[^/]+$/);
}

async function confirmDocument(page: Page) {
  const confirmed = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" &&
      /\/api\/documents\/[^/]+\/status$/.test(new URL(response.url()).pathname),
  );
  await page.getByRole("button", { name: "確認済みにする" }).click();
  expect((await confirmed).ok()).toBe(true);
}

async function openScreen(page: Page, title: string) {
  const menu = page.getByRole("button", { name: "メニュー" });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole("link", { name: title, exact: true }).click();
}

async function showConsultationResult(page: Page, situation: string) {
  await openScreen(page, "相談");
  await page.getByRole("textbox", { name: "状況" }).fill(situation);
  const consultationResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" &&
      /\/api\/consultations$/.test(response.url()),
  );
  await page.getByRole("button", { name: "相談する" }).click();
  expect((await consultationResponse).status()).toBe(201);
  await expect(
    page.getByRole("heading", { name: "似た判断の事例" }),
  ).toBeVisible();
}

async function expectJudgment(page: Page, title: string) {
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("抽出状況", { exact: true })).toBeVisible();
  await expect(page.getByText("抽出判断", { exact: true })).toBeVisible();
  await expect(page.getByText("抽出理由", { exact: true })).toBeVisible();
  await expect(
    page
      .getByTestId("document-judgment-list")
      .locator("dt", { hasText: "判断者" })
      .locator("xpath=following-sibling::dd[1]"),
  ).toHaveText("抽出者");
  await expect(
    page
      .getByTestId("document-judgment-list")
      .locator("dt", { hasText: "組織" })
      .locator("xpath=following-sibling::dd[1]"),
  ).toHaveText("E2E抽出専用組織");
  await expect(page.getByText("抽出原文の引用", { exact: true })).toBeVisible();
}

async function expectNoticeFitsCell(notice: Locator) {
  await expect(notice).toBeVisible();
  const noticeBox = await notice.boundingBox();
  const cellBox = await notice.locator("xpath=..").boundingBox();
  assert.ok(noticeBox);
  assert.ok(cellBox);
  expect(noticeBox.width).toBeGreaterThanOrEqual(cellBox.width * 0.9);
  const lineHeight = await notice.evaluate((element) => {
    const style = getComputedStyle(element);
    return (
      Number.parseFloat(style.lineHeight) ||
      Number.parseFloat(style.fontSize) * 1.5
    );
  });
  expect(noticeBox.height).toBeLessThanOrEqual(lineHeight * 3);
}

test.describe("document extraction", () => {
  for (const viewportWidth of [400, 1280]) {
    test(`no judgment guidance and retry button stay inside ${viewportWidth}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      await openDetail(page, `E2E判断なし ${viewportWidth}px`);
      const guidance = page.getByText("資料から判断を取り出せませんでした。", {
        exact: false,
      });
      const retry = page.getByRole("button", { name: "再度抽出" });
      await expect(guidance).toBeVisible();
      await expect(retry).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath(`no-judgment-${viewportWidth}.png`),
        fullPage: true,
      });
      for (const element of [guidance, retry]) {
        const box = await element.boundingBox();
        assert.ok(box);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewportWidth);
      }
    });
  }

  test("no judgment from the document shows the retry guidance and no confirm button", async ({
    page,
  }) => {
    await openDetail(page, "E2E判断なし no judgment");
    await expect(
      page.getByText("資料から判断を取り出せませんでした。", { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "再度抽出" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "確認済みにする" }),
    ).not.toBeVisible();
  });

  test("extraction starts without a button when the session loads late", async ({
    page,
  }) => {
    let delaySession = false;
    await page.route(/\/api\/session$/, async (route) => {
      if (delaySession) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
      await route.continue();
    });
    await page.goto("/login");
    await submitLogin(
      page,
      "owner@example.test",
      process.env.E2E_PASSWORD ?? "local-e2e-password",
    );
    await expect(
      page.getByRole("heading", { name: "ダッシュボード" }),
    ).toBeVisible();
    delaySession = true;
    await page.getByRole("link", { name: "資料", exact: true }).click();
    await page.getByRole("button", { name: "登録" }).click();
    const dialog = page.getByRole("dialog", { name: "資料を登録" });
    await dialog.getByLabel("資料名").fill("E2E抽出専用 遅い session");
    await dialog.getByRole("radio", { name: "URL" }).check();
    await dialog.getByRole("textbox", { name: "URL" }).fill(documentUrl);
    const extraction = page.waitForResponse(extractionPost);
    await dialog.getByRole("button", { name: "登録", exact: true }).click();
    expect((await extraction).status()).toBe(200);

    let row = rowWithCell(page, "E2E抽出専用 遅い session");
    const blockedMessage = row.getByText(
      "所属組織を割り当ててから抽出してください。",
      { exact: true },
    );
    await expect(blockedMessage).not.toBeVisible();
    await page.reload();
    row = rowWithCell(page, "E2E抽出専用 遅い session");
    const reloadedBlockedMessage = row.getByText(
      "所属組織を割り当ててから抽出してください。",
      { exact: true },
    );
    await expect(row).toContainText("確認待ち");
    await expect(reloadedBlockedMessage).not.toBeVisible();
    await row.getByRole("link", { name: "判断を見る" }).click();
    await expect(
      page.getByRole("heading", { name: "E2E抽出専用 遅い session" }),
    ).toBeVisible();
  });

  test("extracts three decider variants and lists them after confirmation", async ({
    page,
  }) => {
    const title = uniqueTitle("E2E判断3種");
    await openDetail(page, title);
    const list = page.getByTestId("document-judgment-list");
    await expect(list.locator("[data-slot=card]")).toHaveCount(3);
    await expect(list).not.toContainText("（）");
    const card = (decision: string) =>
      list.locator("[data-slot=card]", { hasText: decision });
    const field = (scope: Locator, label: string) =>
      scope
        .locator("dt", { hasText: label })
        .locator("xpath=following-sibling::dd[1]");
    await expect(
      field(card(`${title}: 判断者なしの判断`), "判断者"),
    ).toHaveText("—");
    await expect(field(card(`${title}: 判断者なしの判断`), "理由")).toHaveText(
      "—",
    );
    await expect(field(card(`${title}: 組織なしの判断`), "判断者")).toHaveText(
      `${title}: 組織なしの判断者`,
    );
    await expect(
      field(card(`${title}: 組織なしの判断`), "組織"),
    ).not.toHaveText("—");
    await expect(field(card(`${title}: 組織ありの判断`), "判断者")).toHaveText(
      `${title}: 組織ありの判断者`,
    );
    await expect(field(card(`${title}: 組織ありの判断`), "組織")).toHaveText(
      "E2E判断3種の組織",
    );
    expect(
      await list
        .locator("dd")
        .evaluateAll((values) =>
          values.every((value) => !value.textContent?.trim().startsWith("（")),
        ),
    ).toBe(true);

    await confirmDocument(page);
    await page.getByRole("link", { name: "判断の事例", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "判断の事例" }),
    ).toBeVisible();
    for (const decision of [
      `${title}: 判断者なしの判断`,
      `${title}: 組織なしの判断`,
      `${title}: 組織ありの判断`,
    ]) {
      await expect(page.getByText(decision, { exact: true })).toBeVisible();
    }
  });

  test("shows only 組織 when a decider and organization have the same name", async ({
    page,
  }) => {
    const title = uniqueTitle("E2E同名判断");
    await openDetail(page, title);
    const card = page
      .getByTestId("document-judgment-list")
      .locator("[data-slot=card]")
      .filter({ hasText: `${title}: 同名の判断` });
    await expect(card).toBeVisible();
    await expect(card.locator("dt", { hasText: "判断者" })).toHaveCount(0);
    await expect(
      card
        .locator("dt", { hasText: "組織" })
        .locator("xpath=following-sibling::dd[1]"),
    ).toHaveText("E2E同名の組織");
  });

  test("shows an organization when a judgment has no decider name", async ({
    page,
  }) => {
    const title = uniqueTitle("E2E組織のみ 表示");
    await openDetail(page, title);
    const list = page.getByTestId("document-judgment-list");
    const card = (decision: string) =>
      list.locator("[data-slot=card]", { hasText: decision }).first();
    const field = (scope: Locator, label: string) =>
      scope
        .locator("dt", { hasText: label })
        .locator("xpath=following-sibling::dd[1]");

    await expect(
      card(`${title}: 組織だけの判断`).getByText(`${title}: 組織だけの判断`, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(field(card(`${title}: 組織だけの判断`), "判断者")).toHaveText(
      "—",
    );
    await expect(field(card(`${title}: 組織だけの判断`), "組織")).toHaveText(
      "開発",
    );
  });

  for (const viewportWidth of [1280, 390]) {
    test(`lists an empty judgment reason as an em dash at ${viewportWidth}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      const title = uniqueTitle(`E2E表示3種 理由 ${viewportWidth}`);
      await openDetail(page, title);
      await confirmDocument(page);
      await openScreen(page, "判断の事例");

      const card = page
        .locator(".cards.cols2 > *")
        .filter({ hasText: `${title}: 判断者なしの判断` })
        .first();
      const reason = card
        .locator("dt", { hasText: "理由" })
        .locator("xpath=following-sibling::dd[1]");
      await expect(reason).toHaveText("—");
      await expect(reason).not.toHaveText(/^$/);
    });

    test(`shows a different decider name on a similar judgment card at ${viewportWidth}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      const title = uniqueTitle(`E2E表示3種 判断者 ${viewportWidth}`);
      await openDetail(page, title);
      await confirmDocument(page);
      await showConsultationResult(page, `${title}: 組織あり`);

      const card = page
        .getByRole("region", { name: "似た判断の事例" })
        .locator(".item.case")
        .filter({ hasText: `${title}: 組織ありの判断` })
        .first();
      await expect(card).toContainText(`${title}: 組織ありの判断者`);
    });

    test(`shows an em dash when a similar judgment has no decider at ${viewportWidth}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      const title = uniqueTitle(`E2E表示3種 なし ${viewportWidth}`);
      await openDetail(page, title);
      await confirmDocument(page);
      await showConsultationResult(page, `${title}: 判断者なし`);

      const card = page
        .getByRole("region", { name: "似た判断の事例" })
        .locator(".item.case")
        .filter({ hasText: `${title}: 判断者なしの判断` })
        .first();
      await expect(card).toContainText("判断者: —");
    });
  }

  test("shows only the organization when a similar judgment decider has the same name", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const title = uniqueTitle("E2E同名表示");
    await openDetail(page, title);
    await confirmDocument(page);
    await showConsultationResult(page, `${title}: 同名`);

    const card = page
      .getByRole("region", { name: "似た判断の事例" })
      .locator(".item.case")
      .filter({ hasText: `${title}: 同名の判断` })
      .first();
    await expect(card).toContainText("組織: E2E同名の組織");
    await expect(card.getByText(/判断者:/)).toHaveCount(0);
  });

  for (const viewportWidth of [1280, 390]) {
    test(`keeps long document names visible at ${viewportWidth}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewportWidth, height: 900 });
      const titles = [
        uniqueTitle("E2Elongunbrokendocumentname123".repeat(3)),
        uniqueTitle(
          "資料名を折り返すための長い日本語の資料名を空白なしで登録して画面内に表示できることを確認します".repeat(
            2,
          ),
        ),
      ];
      for (const title of titles) {
        const extraction = page.waitForResponse(extractionPost);
        await register(page, title);
        expect((await extraction).status()).toBe(200);
        await page.waitForLoadState("networkidle");
        const documentList = page.waitForResponse(
          (response) =>
            /\/api\/documents(?:\?.*)?$/.test(response.url()) &&
            response.request().method() === "GET",
        );
        await page.reload();
        await documentList;
        await expect(
          page.getByRole("heading", { name: "資料", exact: true }),
        ).toBeVisible();
        const row = rowWithCell(page, title).or(
          page.locator("[data-slot=card], li, tr").filter({ hasText: title }),
        );
        await expect(row.first()).toBeVisible();
        await expect(row.first()).toContainText("確認待ち");
        await row.first().getByRole("link", { name: "判断を見る" }).click();
        await expect(page).toHaveURL(/\/documents\/[^/]+$/);

        const heading = page.getByRole("heading", {
          name: title,
          exact: true,
        });
        await expect(heading).toBeVisible();
        await expect(
          page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).resolves.toBe(true);
        const headingBox = await heading.boundingBox();
        const renderedTextBox = await heading.evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const box = range.getBoundingClientRect();
          return { x: box.x, width: box.width };
        });
        assert.ok(headingBox);
        expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(
          viewportWidth,
        );
        expect(renderedTextBox.x + renderedTextBox.width).toBeLessThanOrEqual(
          viewportWidth,
        );
      }
    });
  }

  test("stale extracting document offers 再度抽出 in the list", async ({
    page,
  }) => {
    const seedTitle = "E2E抽出専用 stale seed";
    const title = "E2E抽出専用 stale retry";
    const initialExtraction = page.waitForResponse(extractionPost);
    await register(page, seedTitle);
    expect((await initialExtraction).status()).toBe(200);
    await page.reload();
    const row = rowWithCell(page, title);
    const retry = row.getByRole("button", { name: "再度抽出" });
    await expect(retry).toBeVisible();
    const extraction = page.waitForResponse(extractionPost);
    await retry.click();
    expect((await extraction).status()).toBe(200);
  });

  test("判断を見る stays on one line at 390, 1280 and 1440 widths", async ({
    page,
  }) => {
    const title = "E2E抽出専用 link wrap";
    await page.setViewportSize({ width: 1440, height: 900 });
    const extraction = page.waitForResponse(extractionPost);
    await register(page, title);
    expect((await extraction).status()).toBe(200);
    await page.reload();
    await expect(rowWithCell(page, title)).toContainText("確認待ち");

    for (const width of [390, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const link = page
        .locator("tr", { hasText: title })
        .getByRole("link", { name: "判断を見る" });
      await expect(link).toBeVisible();
      expect(
        await link.evaluate((element) => element.getClientRects().length),
      ).toBe(1);
      const linkBox = await link.boundingBox();
      const cellBox = await link.locator("xpath=ancestor::td[1]").boundingBox();
      assert.ok(linkBox);
      assert.ok(cellBox);
      expect(linkBox.height).toBeLessThanOrEqual(48);
      expect(linkBox.x + linkBox.width).toBeLessThanOrEqual(
        cellBox.x + cellBox.width + 1,
      );
    }
  });

  test("failure notice spans the mobile table cell", async ({ page }) => {
    await page.route(
      /\/api\/documents\/[^/]+\/extractions$/,
      async (route) => {
        await route.fulfill({ status: 502, json: { error: "Bad Gateway" } });
      },
      { times: 1 },
    );
    const extraction = page.waitForResponse(extractionPost);
    await register(page, "E2E抽出専用 mobile failure");
    expect((await extraction).status()).toBe(502);
    await page.setViewportSize({ width: 390, height: 844 });
    const notice = page.getByRole("alert").filter({
      hasText: "判断を抽出できませんでした。もう一度抽出できます。",
    });
    await expectNoticeFitsCell(notice);
  });

  test("document detail separates status, judgment card and confirmation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openDetail(page, "E2E抽出専用 detail spacing");
    const status = page.getByText("確認待ち", { exact: true });
    const card = page
      .getByTestId("document-judgment-list")
      .locator("[data-slot=card]")
      .first();
    const button = page.getByRole("button", { name: "確認済みにする" });
    await expect(card).toBeVisible();
    await expect(button).toBeVisible();
    const statusBox = await status.boundingBox();
    const cardBox = await card.boundingBox();
    const buttonBox = await button.boundingBox();
    assert.ok(statusBox);
    assert.ok(cardBox);
    assert.ok(buttonBox);
    expect(buttonBox.width).toBeLessThan(1440 * 0.5);
    expect(Math.abs(buttonBox.x - cardBox.x)).toBeLessThanOrEqual(2);
    expect(cardBox.y - (statusBox.y + statusBox.height)).toBeGreaterThanOrEqual(
      8,
    );
    expect(buttonBox.y - (cardBox.y + cardBox.height)).toBeGreaterThanOrEqual(
      8,
    );
  });

  test("judgment without criteria shows a dash for 判断軸", async ({
    page,
  }) => {
    await openDetail(page, "E2E抽出専用 empty criteria");
    const criterion = page
      .getByTestId("document-judgment-list")
      .locator("dt", { hasText: "判断軸" })
      .locator("xpath=following-sibling::dd[1]");
    await expect(criterion).toHaveText("—");
  });

  test("S1 list row shows review status without judgment quotes", async ({
    page,
  }) => {
    const extraction = page.waitForResponse(extractionPost);
    await register(page, "E2E抽出専用 list2");
    expect((await extraction).status()).toBe(200);
    const row = rowWithCell(page, "E2E抽出専用 list2");
    await expect(row).toContainText("確認待ち");
    await expect(row).not.toContainText("原文の引用");
  });

  test("S2 opens judgment detail from the document row", async ({ page }) => {
    const title = "E2E抽出専用 detail2";
    await openDetail(page, title);
    await expectJudgment(page, title);
    await expect(page.getByText("原文の引用", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "原文を開く" }),
    ).toHaveAttribute("href", documentUrl);
  });

  test("S3 opens and reloads the detail URL in a new page", async ({
    page,
    context,
  }) => {
    const title = "E2E抽出専用 direct2";
    await openDetail(page, title);
    const detailUrl = page.url();
    const direct = await context.newPage();
    await direct.goto(detailUrl);
    await expectJudgment(direct, title);
    await direct.reload();
    await expectJudgment(direct, title);
  });

  test("S4 confirms the judgment on the detail page", async ({ page }) => {
    const title = "E2E抽出専用 confirm2";
    await openDetail(page, title);
    const confirmation = page.waitForRequest(
      (request) =>
        request.method() === "PUT" &&
        /\/api\/documents\/[^/]+\/status$/.test(request.url()),
    );
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PUT" &&
        /\/api\/documents\/[^/]+\/status$/.test(response.url()),
    );
    await confirmDocument(page);
    expect((await confirmation).postDataJSON()).toEqual({
      status: "extracted",
    });
    expect((await saved).status()).toBe(200);
    await page.goto("/documents");
    const row = rowWithCell(page, title);
    await expect(row).toContainText("抽出済み");
    await expect(row.getByRole("button", { name: /抽出/ })).toHaveCount(0);
  });

  test("S5 simulated 502 AI failure appears in the document row", async ({
    page,
  }) => {
    await page.route(
      /\/api\/documents\/[^/]+\/extractions$/,
      async (route) => {
        await route.fulfill({ status: 502, json: { error: "Bad Gateway" } });
      },
      { times: 1 },
    );
    await register(page, "E2E抽出専用 failure2");
    const row = rowWithCell(page, "E2E抽出専用 failure2");
    await expect(row.getByText("抽出に失敗", { exact: true })).toBeVisible();
    await expect(
      row.getByText("判断を抽出できませんでした。もう一度抽出できます。"),
    ).toBeVisible();
    await expect(row.getByRole("button", { name: "再度抽出" })).toBeVisible();
  });
});

test("returning during extraction reloads the document status from the server", async ({
  page,
}) => {
  const extraction = page.waitForResponse(
    (response) =>
      /\/api\/documents\/[^/]+\/extractions$/.test(response.url()) &&
      response.request().method() === "POST",
  );
  await page.route(/\/api\/documents\/[^/]+\/extractions$/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await register(page, "E2E抽出専用 再表示");
  await page.getByRole("link", { name: "ダッシュボード", exact: true }).click();
  const response = await extraction;
  expect(response.status()).toBe(200);
  const documentList = page.waitForResponse(
    (result) =>
      /\/api\/documents(?:\?.*)?$/.test(result.url()) &&
      result.request().method() === "GET",
  );
  await page.getByRole("link", { name: "資料", exact: true }).click();
  expect((await documentList).status()).toBe(200);
  await expect(rowWithCell(page, "E2E抽出専用 再表示")).toContainText(
    "確認待ち",
  );
});
