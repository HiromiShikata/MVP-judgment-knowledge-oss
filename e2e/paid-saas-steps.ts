import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page } from "@playwright/test";

const mailDirFromEnv = process.env.E2E_MAIL_DIR;
if (mailDirFromEnv === undefined || mailDirFromEnv === "")
  throw new Error("E2E_MAIL_DIR is required");
export const mailDir: string = mailDirFromEnv;
export const screenshotDir = join(process.cwd(), "test-results", "paid-saas");
export const planName = "テスト用スタンダードプラン";
export const ownerPassword = "paid-saas-admin-2026";

export type Shot = (name: string) => Promise<void>;
export const noShot: Shot = async () => {};

export const uniqueEmail = (scene: string, label: string) =>
  `paid-saas-${scene}-${label}-${Date.now()}@example.test`;

type SentMail = { to: string; subject: string; text: string };

const readSentMails = (): SentMail[] =>
  readdirSync(mailDir)
    .sort()
    .map((file) => {
      const record = JSON.parse(readFileSync(join(mailDir, file), "utf8")) as {
        body: string;
      };
      const sent = JSON.parse(record.body) as {
        Destination: { ToAddresses: string[] };
        Content: {
          Simple: {
            Subject: { Data: string };
            Body: { Text: { Data: string } };
          };
        };
      };
      return {
        to: sent.Destination.ToAddresses[0] ?? "",
        subject: sent.Content.Simple.Subject.Data,
        text: sent.Content.Simple.Body.Text.Data,
      };
    });

const mailsTo = (to: string, subject: string) =>
  readSentMails().filter((mail) => mail.to === to && mail.subject === subject);

export async function openMailLink(page: Page, to: string, subject: string) {
  await expect.poll(() => mailsTo(to, subject).length).toBe(1);
  const [mail] = mailsTo(to, subject);
  const link = new URL(/https?:\/\/\S+/.exec(mail?.text ?? "")?.[0] ?? "");
  await page.goto(`${link.pathname}${link.search}`);
}

export const contractLoaded = (page: Page) =>
  page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/subscription" &&
      response.request().method() === "GET",
  );

export const detailValue = (page: Page, label: string) =>
  page.locator(`dt:text-is("${label}") + dd`);

export const screenshotWidths = [1280, 375] as const;

export async function capture(page: Page, name: string) {
  mkdirSync(screenshotDir, { recursive: true });
  const original = page.viewportSize();
  for (const width of screenshotWidths) {
    await page.setViewportSize({
      width,
      height: original?.height ?? 800,
    });
    await page.screenshot({
      path: join(screenshotDir, `${name}-${width}.png`),
      fullPage: true,
    });
  }
  if (original !== null) await page.setViewportSize(original);
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, `no box for ${selector}`).not.toBeNull();
  return box ?? { x: 0, y: 0, width: 0, height: 0 };
}

// Checks the first card at both widths: no horizontal overflow, centred in the
// viewport (within 2 px), inside its container, at least minTop px from the
// top edge, and (when given) its first `below` element starts under its bottom.
export async function expectCardLayoutAtBothWidths(
  page: Page,
  input: {
    card: string;
    container?: string;
    minTop: number;
    below?: string;
  },
) {
  const original = page.viewportSize();
  for (const width of screenshotWidths) {
    await page.setViewportSize({
      width,
      height: original?.height ?? 800,
    });
    await expectNoHorizontalOverflow(page);
    const card = await boxOf(page, input.card);
    const clientWidth = await page.evaluate(
      () => document.documentElement.clientWidth,
    );
    const centre = card.x + card.width / 2;
    expect(Math.abs(centre - clientWidth / 2)).toBeLessThanOrEqual(2);
    expect(card.x).toBeGreaterThanOrEqual(0);
    expect(card.x + card.width).toBeLessThanOrEqual(clientWidth);
    expect(card.y).toBeGreaterThanOrEqual(input.minTop);
    if (input.container !== undefined) {
      const container = await boxOf(page, input.container);
      expect(card.x).toBeGreaterThanOrEqual(container.x);
      expect(card.x + card.width).toBeLessThanOrEqual(
        container.x + container.width,
      );
    }
    if (input.below !== undefined) {
      const below = await boxOf(page, input.below);
      expect(below.y).toBeGreaterThanOrEqual(card.y + card.height);
    }
  }
  if (original !== null) await page.setViewportSize(original);
}

// The page heading (h1) of the current page must have the same font size as
// the heading of the dashboard. Returns to the current page afterwards.
export async function expectTitleSizeMatchesDashboard(page: Page) {
  const headingSize = () =>
    page
      .getByRole("heading", { level: 1 })
      .evaluate((element) => getComputedStyle(element).fontSize);
  const titleSize = await headingSize();
  await page.getByRole("link", { name: "ダッシュボード", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  expect(await headingSize()).toBe(titleSize);
  await page.goBack();
}

// The title of a legal page must have the same font size as the dashboard
// heading at both widths. Requires a signed-in session; returns to the legal
// page afterwards.
export async function expectLegalTitleSizeMatchesDashboardAtBothWidths(
  page: Page,
  legalPath: string,
) {
  const original = page.viewportSize();
  const headingSize = () =>
    page
      .getByRole("heading", { level: 1 })
      .evaluate((element) => getComputedStyle(element).fontSize);
  for (const width of screenshotWidths) {
    await page.setViewportSize({
      width,
      height: original?.height ?? 800,
    });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "ダッシュボード" }),
    ).toBeVisible();
    const dashboardSize = await headingSize();
    await page.goto(legalPath);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await headingSize(),
      `${legalPath} title font size at ${width} px`,
    ).toBe(dashboardSize);
  }
  if (original !== null) await page.setViewportSize(original);
}

// On a legal page, the gap from the title to the version line, and from the
// version line to the block after it (the first article heading or paragraph),
// is at least 12 px at both widths.
export async function expectLegalTitleSpacingAtBothWidths(page: Page) {
  const original = page.viewportSize();
  const title = page.getByRole("heading", { level: 1 });
  const version = page.locator(".legal-document > .muted");
  const next = page.locator(".legal-document > .muted + *");
  for (const width of screenshotWidths) {
    await page.setViewportSize({
      width,
      height: original?.height ?? 800,
    });
    const titleBox = await title.boundingBox();
    const versionBox = await version.first().boundingBox();
    const nextBox = await next.first().boundingBox();
    expect(titleBox, `no title box at ${width} px`).not.toBeNull();
    expect(versionBox, `no version box at ${width} px`).not.toBeNull();
    expect(nextBox, `no block after the version at ${width} px`).not.toBeNull();
    if (titleBox === null || versionBox === null || nextBox === null) return;
    expect(
      versionBox.y - (titleBox.y + titleBox.height),
      `gap from the title to the version line at ${width} px`,
    ).toBeGreaterThanOrEqual(12);
    expect(
      nextBox.y - (versionBox.y + versionBox.height),
      `gap from the version line to the next block at ${width} px`,
    ).toBeGreaterThanOrEqual(12);
  }
  if (original !== null) await page.setViewportSize(original);
}

// The title of the legal page fits on one line at 375 px: its box is no taller
// than 1.5 times its line height (normal is taken as 1.3 times the font size).
export async function expectLegalTitleOneLineAt375(page: Page) {
  const original = page.viewportSize();
  await page.setViewportSize({ width: 375, height: original?.height ?? 812 });
  const title = page.getByRole("heading", { level: 1 });
  const box = await title.boundingBox();
  expect(box, "no title box at 375 px").not.toBeNull();
  const metrics = await title.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      lineHeight: style.lineHeight,
    };
  });
  const lineHeight =
    metrics.lineHeight === "normal"
      ? metrics.fontSize * 1.3
      : Number.parseFloat(metrics.lineHeight);
  expect(box?.height ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(
    lineHeight * 1.5,
  );
  if (original !== null) await page.setViewportSize(original);
}

export async function signUpAccount(
  page: Page,
  input: { email: string; tenantName: string; userName: string },
  shot: Shot,
) {
  await page.goto("/signup");
  await page.getByLabel("メールアドレス").fill(input.email);
  await page.getByRole("button", { name: "確認メールを送る" }).click();
  await expect(
    page.getByRole("heading", { name: "確認メールを送りました" }),
  ).toBeVisible();
  await openMailLink(page, input.email, "判断ナレッジへの新規登録");
  await page.getByLabel("組織名").fill(input.tenantName);
  await page.getByLabel("氏名").fill(input.userName);
  await page.getByLabel("パスワード（12 文字以上）").fill(ownerPassword);
  await page.getByRole("checkbox", { name: /利用規約\s*に同意します/ }).check();
  await page
    .getByRole("checkbox", { name: /プライバシーポリシー\s*に同意します/ })
    .check();
  await shot("signup-verify");
  const registered = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/public/signups" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "登録する" }).click();
  expect((await registered).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/signup\/plan$/);
}

export async function payForPlan(page: Page, shot: Shot) {
  await expect(
    page.getByRole("heading", { name: "プランを選ぶ" }),
  ).toBeVisible();
  await page.getByRole("button", { name: `${planName} を選ぶ` }).click();
  await expect(page).toHaveURL(/\/signup\/confirm\?plan=standard-test$/);
  await expect(page.locator(".signup-confirmation")).toBeVisible();
  await shot("confirmation");
  await page.getByRole("button", { name: "支払いに進む" }).click();
  await page.waitForURL(/\/stub\/checkout\//);
  const loaded = contractLoaded(page);
  await page.getByRole("button", { name: "テストカードで支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=success$/);
  await loaded;
  await expect(detailValue(page, "状態")).toHaveText("利用中");
}

export async function logIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("メール", { exact: true }).fill(email);
  await page.getByLabel("パスワード").fill(password);
  const session = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/session" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  expect((await session).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/(?:signup\/plan)?$/);
}

export async function logOut(page: Page) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("button", { name: "ログイン", exact: true }),
  ).toBeVisible();
}

export async function createRole(page: Page, name: string) {
  await page.goto("/roles");
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/roles" &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "ロールを作成" }).click();
  await page.getByLabel("ロール名").fill(name);
  await page.getByRole("button", { name: "作成", exact: true }).click();
  expect((await created).ok()).toBeTruthy();
  await page
    .getByRole("dialog", { name: "ロールを作成" })
    .getByRole("button", { name: "閉じる" })
    .click();
}

export async function createUser(
  page: Page,
  input: { email: string; name: string; password: string; roleName: string },
) {
  await page.goto("/users");
  await page.getByRole("button", { name: "発行", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("メールアドレス").fill(input.email);
  await dialog.getByLabel("名前").fill(input.name);
  await dialog.getByLabel("パスワード").fill(input.password);
  await dialog.getByRole("checkbox", { name: input.roleName }).check();
  const issued = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/users" &&
      response.request().method() === "POST",
  );
  await dialog.getByRole("button", { name: "発行", exact: true }).click();
  expect((await issued).ok()).toBeTruthy();
  await expect(dialog).toBeHidden();
}
