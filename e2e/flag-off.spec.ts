import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { setDocumentExtractionFeatureFlag } from "./feature-flags";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";

test.describe.configure({ mode: "serial" });

test.describe("flag-off server", () => {
  test("keeps the dashboard available while document extraction is off", async ({
    page,
  }) => {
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
    await expect(
      page.getByRole("link", { name: "資料", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "判断の事例", exact: true }),
    ).toBeVisible();

    await page.getByRole("link", { name: "判断の事例", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "判断の事例", exact: true }),
    ).toBeVisible();
  });

  test("keeps the document detail page free of extraction errors when extraction is off", async ({
    page,
  }) => {
    const title = "E2E抽出無効の資料詳細";
    const documentId = await register(page, title);
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    await page.goto(`/documents/${documentId}`);
    await expect(
      page.getByRole("heading", { name: "資料の詳細" }),
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    const judgmentCasesRequests = requests.filter((url) =>
      url.endsWith("/judgment-cases"),
    );
    expect(judgmentCasesRequests).toEqual([]);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /抽出/ })).toHaveCount(0);
    await expect(page.getByText("抽出に失敗")).toHaveCount(0);
  });

  const documentUrl = "https://example.com/e2e-document.pdf";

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
    await dialog.getByRole("textbox", { name: "URL" }).fill(documentUrl);
    const responsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/documents") &&
        response.request().method() === "POST",
    );
    await dialog.getByRole("button", { name: "登録", exact: true }).click();
    return ((await responsePromise).json() as Promise<{ id: string }>).then(
      (body) => body.id,
    );
  }

  const extractionPost = (response: import("@playwright/test").Response) =>
    /\/api\/documents\/[^/]+\/extractions$/.test(response.url()) &&
    response.request().method() === "POST";

  function usageSql(date: string, count: number | null) {
    return `DELETE FROM ai_daily_usage WHERE usage_date = '${date}' AND kind = 'extraction'; INSERT INTO ai_daily_usage (usage_date, kind, count) SELECT '${date}', 'extraction', ${count} WHERE ${count} IS NOT NULL;`;
  }

  function executeD1(sql: string) {
    return execFileSync(
      "npx",
      [
        "wrangler",
        "d1",
        "execute",
        "mvp-judgment-knowledge",
        "--local",
        "--persist-to",
        process.env.E2E_FLAG_OFF_PERSIST_DIR as string,
        "--command",
        sql,
        "--json",
      ],
      { encoding: "utf8" },
    );
  }

  async function expectNoticeFitsCell(notice: Locator) {
    await expect(notice).toBeVisible();
    let boxes: { notice: { width: number }; cell: { width: number } } | null =
      null;
    await expect
      .poll(async () => {
        const noticeBox = await notice.boundingBox();
        const cellBox = await notice.locator("xpath=..").boundingBox();
        if (noticeBox && cellBox) boxes = { notice: noticeBox, cell: cellBox };
        return boxes !== null;
      })
      .toBe(true);
    assert.ok(boxes);
    const { notice: noticeBox, cell: cellBox } = boxes;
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

  test.describe("document extraction daily limit", () => {
    test.beforeAll(() =>
      setDocumentExtractionFeatureFlag(
        process.env.E2E_FLAG_OFF_PERSIST_DIR as string,
      ),
    );

    test("daily limit notice spans the mobile table cell", async ({ page }) => {
      const date = new Date().toISOString().slice(0, 10);
      const result = JSON.parse(
        executeD1(
          `SELECT count FROM ai_daily_usage WHERE usage_date = '${date}' AND kind = 'extraction'`,
        ),
      ) as { results: { count: number }[] }[];
      const originalCount = result[0].results[0]?.count ?? null;
      try {
        executeD1(
          usageSql(date, Number(process.env.AI_DAILY_EXTRACTION_LIMIT ?? 20)),
        );
        const extraction = page.waitForResponse(extractionPost);
        await register(page, "E2E抽出専用 mobile limit");
        expect((await extraction).status()).toBe(429);
        await page.setViewportSize({ width: 390, height: 844 });
        const notice = page
          .getByRole("alert")
          .filter({ hasText: "1日の利用上限に達しました。" });
        await expectNoticeFitsCell(notice);
      } finally {
        executeD1(usageSql(date, originalCount));
      }
    });

    test("S6 real daily limit appears in the document row", async ({
      page,
    }) => {
      const date = new Date().toISOString().slice(0, 10);
      const result = JSON.parse(
        executeD1(
          `SELECT count FROM ai_daily_usage WHERE usage_date = '${date}' AND kind = 'extraction'`,
        ),
      ) as { results: { count: number }[] }[];
      const originalCount = result[0].results[0]?.count ?? null;
      try {
        executeD1(
          usageSql(date, Number(process.env.AI_DAILY_EXTRACTION_LIMIT ?? 20)),
        );
        const extraction = page.waitForResponse(extractionPost);
        await register(page, "E2E抽出専用 limit2");
        const response = await extraction;
        expect(response.status()).toBe(429);
        const body = (await response.json()) as {
          error: string;
          resumeAt: string;
        };
        const jst = new Date(
          new Date(body.resumeAt).getTime() + 9 * 60 * 60 * 1000,
        );
        const localDate = `${jst.getUTCFullYear()}年${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日`;
        expect(body.error).toBe(
          `1日の利用上限に達しました。${localDate} 09:00（日本時間）以降に利用できます。`,
        );
        const row = rowWithCell(page, "E2E抽出専用 limit2");
        await expect(row).toContainText("登録済み");
        await expect(row).toContainText(body.error);
        await expect(row).toContainText("1日の利用上限に達しました。");
        await expect(row).toContainText(/\d{4}年\d{1,2}月\d{1,2}日/);
        await expect(row).toContainText(`${localDate} 09:00`);
        await expect(page.locator("body")).not.toContainText("T00:00:00");
        await expect(page.locator("body")).not.toContainText(".000Z");
        await expect(row.getByRole("button", { name: /抽出/ })).toBeVisible();
      } finally {
        executeD1(usageSql(date, originalCount));
      }
    });
  });
});
