import { expect, type Locator, type Page, test } from "@playwright/test";
import { setDocumentExtractionFeatureFlag } from "./feature-flags";
import { submitLogin } from "./session-login";

const superAdmin = {
  email: "admin@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const screens = [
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
  "テナント",
] as const;

async function openLogin(page: Page) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
}

async function signInAsSuperAdmin(page: Page) {
  await openLogin(page);
  await submitLogin(page, superAdmin.email, superAdmin.password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function waitForScreen(page: Page, title: string) {
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible();
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0);
}

const screenDataPath: Partial<Record<string, string>> = {
  相談: "/api/organizations",
  相談の履歴: "/api/consultations",
  判断の事例: "/api/judgment-cases",
  判断軸: "/api/judgment-criteria",
  資料: "/api/documents",
  利用者: "/api/users",
  組織: "/api/organizations",
  ロール: "/api/roles",
  テナント: "/api/tenants",
  設定: "/api/tenant-settings",
};

test.beforeAll(() => setDocumentExtractionFeatureFlag());

async function navigateToScreen(page: Page, title: string) {
  const menu = page.getByRole("button", { name: "メニュー" });
  if (await menu.isVisible()) await menu.click();
  const dataPath = screenDataPath[title];
  const dataResponse = dataPath
    ? page.waitForResponse(
        (response) =>
          response.request().method() === "GET" &&
          new URL(response.url()).pathname === dataPath &&
          response.ok(),
      )
    : null;
  await page.getByRole("link", { name: title, exact: true }).click();
  if (dataResponse) await dataResponse;
  await waitForScreen(page, title);
}

async function assertNoOverflow(page: Page) {
  await expect(
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).resolves.toBe(true);
  await expect(
    page
      .locator("main")
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).resolves.toBe(true);
}

async function assertIcon(locator: Locator) {
  await expect(
    locator.locator("svg[aria-hidden='true']").first(),
  ).toBeVisible();
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`screens at ${viewport.width}px`, () => {
    test.use({ viewport });

    test("renders login contract without overflow", async ({ page }) => {
      await openLogin(page);
      await expect(page.getByLabel("メール")).toBeVisible();
      await expect(page.getByLabel("パスワード")).toBeVisible();
      await expect(
        page.getByRole("button", { name: "ログイン", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: /Google/ })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /パスワード/ })).toHaveCount(
        0,
      );
      await assertNoOverflow(page);
    });

    for (const title of screens) {
      test(`renders ${title} after loading without overflow`, async ({
        page,
      }) => {
        await signInAsSuperAdmin(page);
        await navigateToScreen(page, title);
        await assertNoOverflow(page);
        await expect(page.locator("h1")).toHaveCount(1);
        await assertIcon(page.locator("h1").locator(".."));
        const banner = page.getByRole("banner");
        if (viewport.width === 1280) {
          await expect(
            banner.getByRole("combobox", { name: "テナント" }),
          ).toBeVisible();
        } else {
          await expect(
            banner.getByRole("combobox", { name: "テナント" }),
          ).toHaveCount(0);
          await expect(
            banner.getByRole("button", { name: "メニュー" }),
          ).toBeVisible();
          const brand = banner.getByRole("link", {
            name: "設計判断ライブラリ",
            exact: true,
          });
          await expect(brand).toBeVisible();
          await expect(
            brand.evaluate(
              (element) => element.scrollWidth <= element.clientWidth,
            ),
          ).resolves.toBe(true);
          await expect(banner.locator(".user svg")).toBeVisible();
          await expect(
            banner.getByRole("button", { name: "ログアウト" }),
          ).toHaveCount(1);
          await page.getByRole("button", { name: "メニュー" }).click();
          await expect(
            page
              .getByRole("navigation")
              .getByRole("combobox", { name: "テナント" }),
          ).toBeVisible();
        }
        await assertIcon(
          page.getByRole("banner").getByRole("button", { name: "ログアウト" }),
        );
        for (const link of await page
          .getByRole("navigation")
          .getByRole("link")
          .all())
          await assertIcon(link);
      });
    }

    test("keeps the signed-in user as the only header user", async ({
      page,
    }) => {
      await signInAsSuperAdmin(page);
      const banner = page.getByRole("banner");
      await expect(
        banner.getByText("所有者 架空", { exact: true }),
      ).toHaveCount(0);
      await expect(
        banner.getByText("管理者 架空", { exact: true }),
      ).toHaveCount(1);
    });

    test("opens and closes the mobile navigation through its menu button", async ({
      page,
    }) => {
      if (viewport.width !== 390) return;
      await signInAsSuperAdmin(page);
      const menu = page.getByRole("button", { name: "メニュー" });
      await expect(menu).toBeVisible();
      await menu.click();
      const navigation = page.getByRole("navigation");
      await expect(navigation).toBeVisible();
      for (const link of await navigation.getByRole("link").all())
        await expect(link).toBeVisible();
      await navigation.getByRole("link", { name: "相談", exact: true }).click();
      await expect(navigation).toBeHidden();
    });

    test("uses icon-bearing search and file controls", async ({ page }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "判断の事例");
      const caseSearch = page.getByLabel("検索");
      await expect(caseSearch).toBeVisible();
      await assertIcon(caseSearch.locator(".."));
      const caseSearchBox = await caseSearch.boundingBox();
      const caseSearchIconBox = await caseSearch
        .locator("..")
        .locator("svg[aria-hidden='true']")
        .first()
        .boundingBox();
      if (!caseSearchBox || !caseSearchIconBox)
        throw new Error("search icon and input must have bounding boxes");
      expect(caseSearchIconBox.x).toBeGreaterThanOrEqual(caseSearchBox.x);
      expect(caseSearchIconBox.y).toBeGreaterThanOrEqual(caseSearchBox.y);
      expect(caseSearchIconBox.x + caseSearchIconBox.width).toBeLessThanOrEqual(
        caseSearchBox.x + caseSearchBox.width,
      );
      expect(
        caseSearchIconBox.y + caseSearchIconBox.height,
      ).toBeLessThanOrEqual(caseSearchBox.y + caseSearchBox.height);
      await expect(page.getByLabel("組織")).toBeVisible();
      await expect(page.getByLabel("判断軸")).toBeVisible();
      await navigateToScreen(page, "組織");
      await expect(page.getByText("CSV を選択", { exact: true })).toBeVisible();
      await expect(page.getByLabel("CSV ファイル")).toBeHidden();
      await navigateToScreen(page, "相談");
      await expect(
        page.getByText("画像・CSV を選択", { exact: true }),
      ).toBeVisible();
      await expect(page.getByLabel("添付資料")).toBeHidden();
    });

    test("shows the consultation columns at each viewport", async ({
      page,
    }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "相談");
      const situation = page.getByRole("region", { name: "状況" });
      const similar = page.getByRole("region", { name: "似た判断の事例" });
      await expect(situation).toBeVisible();
      await expect(similar).toBeVisible();
      const situationBox = await situation.boundingBox();
      const similarBox = await similar.boundingBox();
      expect(situationBox).not.toBeNull();
      expect(similarBox).not.toBeNull();
      if (!situationBox || !similarBox)
        throw new Error("consultation columns must have bounding boxes");
      if (viewport.width === 1280)
        expect(similarBox.x).toBeGreaterThan(
          situationBox.x + situationBox.width,
        );
      else expect(Math.abs(similarBox.x - situationBox.x)).toBeLessThan(2);
    });

    test("exposes filters and conditional creation controls", async ({
      page,
    }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "相談の履歴");
      await expect(page.getByRole("tab", { name: "自分の相談" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "組織の相談" })).toBeVisible();
      await expect(
        page.getByLabel("状態").locator("option").first(),
      ).toHaveText("状態: すべて");
      await navigateToScreen(page, "利用者");
      await expect(page.getByRole("tab", { name: "利用者" })).toBeVisible();
      await expect(page.getByRole("tab", { name: "招待中" })).toBeVisible();
      await navigateToScreen(page, "資料");
      await expect(page.getByLabel("状態")).toBeVisible();
      await navigateToScreen(page, "判断軸");
      await expect(page.getByLabel("組織")).toBeVisible();
      await navigateToScreen(page, "テナント");
      await expect(
        page.getByRole("region", { name: "テナントの Owner" }),
      ).toHaveCount(0);
      await navigateToScreen(page, "ロール");
      await expect(page.getByLabel("ロール名")).toHaveCount(0);
      await page.getByRole("button", { name: "ロールを作成" }).click();
      await expect(
        page
          .getByRole("dialog", { name: "ロールを作成" })
          .getByLabel("ロール名"),
      ).toBeVisible();
    });

    test("renders organization and settings cards", async ({ page }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "組織");
      await expect(
        page.getByRole("region", { name: "CSV の取り込み" }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: "取り込みの結果" }),
      ).toBeVisible();
      await navigateToScreen(page, "設定");
      await expect(page.getByRole("region", { name: "利用者" })).toBeVisible();
      await expect(
        page.getByRole("region", { name: "テナントのログイン" }),
      ).toBeVisible();
      await expect(
        page.getByRole("region", { name: /パスワード/ }),
      ).toHaveCount(0);
    });

    test("shows documents and the matching extracted document count", async ({
      page,
    }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "資料");
      const documentRows = page.locator("table tbody tr");
      await expect(documentRows.first()).toBeVisible();
      const allDocumentCount = await documentRows.count();
      expect(allDocumentCount).toBeGreaterThan(0);

      await navigateToScreen(page, "ダッシュボード");
      const extractedDocumentMetric = page
        .getByRole("link", { name: /抽出済みの資料/ })
        .locator(".num");
      await expect(extractedDocumentMetric).toHaveText(/^\d+$/);
      const extractedDocumentCount = Number(
        await extractedDocumentMetric.innerText(),
      );
      expect(extractedDocumentCount).toBeGreaterThan(0);

      await navigateToScreen(page, "資料");
      await page.getByLabel("状態").selectOption("extracted");
      await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(
        0,
      );
      const extractedDocumentRows = page.locator("table tbody tr");
      await expect(extractedDocumentRows.first()).toBeVisible();
      await expect(extractedDocumentRows).toHaveCount(extractedDocumentCount);
    });

    test("renders judgment case list and detail columns", async ({ page }) => {
      await signInAsSuperAdmin(page);
      await navigateToScreen(page, "判断の事例");
      await expect(
        page.getByRole("link", { name: "相談へ", exact: true }),
      ).toHaveAttribute("href", "/consultations/new");
      const cards = page.locator(".cards.cols2 > *");
      expect(await cards.count()).toBeGreaterThan(0);
      for (const card of await cards.all())
        await expect(
          card.getByRole("link", { name: "詳細", exact: true }),
        ).toBeVisible();
      await cards
        .first()
        .getByRole("link", { name: "詳細", exact: true })
        .click();
      await waitForScreen(page, "判断の事例");
      await expect(
        page.getByRole("link", { name: "一覧へ", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("region", { name: "内容" })).toBeVisible();
      await expect(page.getByRole("region", { name: "資料" })).toBeVisible();
    });
  });
}
