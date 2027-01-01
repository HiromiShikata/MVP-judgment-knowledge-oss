import { createHmac, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import {
  boxOf,
  expectCardLayoutAtBothWidths,
  expectLegalTitleOneLineAt375,
  expectLegalTitleSizeMatchesDashboardAtBothWidths,
  expectLegalTitleSpacingAtBothWidths,
  expectTitleSizeMatchesDashboard,
  mailDir,
} from "./paid-saas-steps";

test.describe.configure({ mode: "serial" });

const password = `pw-${randomBytes(12).toString("hex")}`;
const renewedPassword = `pw-renewed-${randomBytes(12).toString("hex")}`;
const organizationName = "テスト株式会社";
const userName = "テスト 太郎";
const planName = "テスト用スタンダードプラン";
const screenshotDir = join(process.cwd(), "test-results", "paid-saas");

type SentMail = { to: string; subject: string; text: string };
type Shot = (name: string) => Promise<void>;

const noShot: Shot = async () => {};

const uniqueEmail = (scene: string) =>
  `paid-saas-${scene}-${Date.now()}@example.test`;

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

async function openMailLink(page: Page, to: string, subject: string) {
  await expect.poll(() => mailsTo(to, subject).length).toBe(1);
  const [mail] = mailsTo(to, subject);
  const link = new URL(/https?:\/\/\S+/.exec(mail?.text ?? "")?.[0] ?? "");
  await page.goto(`${link.pathname}${link.search}`);
}

const base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function base32Decode(input: string): Buffer {
  const bytes: number[] = [];
  let bits = 0;
  let value = 0;
  for (const char of input.replaceAll(" ", "").replaceAll("=", "")) {
    value = ((value << 5) | base32Alphabet.indexOf(char)) & 0xffffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function totpAt(secret: string, unixSeconds: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(unixSeconds / 30)));
  const digest = createHmac("sha1", base32Decode(secret))
    .update(counter)
    .digest();
  const offset = digest.readUInt8(digest.length - 1) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

const contractLoaded = (page: Page) =>
  page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/subscription" &&
      response.request().method() === "GET",
  );

const fieldValue = (page: Page, label: string) =>
  page.locator(`dt:text-is("${label}") + dd`);

const usageItem = (page: Page, label: string) =>
  page.locator(".usage-limit-meter__item").filter({ hasText: label });

async function askOneConsultation(page: Page, situation: string) {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await page.getByRole("textbox", { name: "状況" }).fill(situation);
  await page.getByRole("button", { name: "相談する" }).click();
  await expect(page).toHaveURL(/\/consultations\/(?!new$)[^/]+$/);
  await expect(
    page.getByRole("heading", { name: "状況", exact: true }),
  ).toBeVisible();
}

async function capture(page: Page, name: string) {
  mkdirSync(screenshotDir, { recursive: true });
  const original = page.viewportSize();
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: original?.height ?? 800 });
    await page.screenshot({
      path: join(screenshotDir, `${name}-${width}.png`),
      fullPage: true,
    });
  }
  if (original !== null) await page.setViewportSize(original);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

async function signUpAccount(page: Page, email: string, shot: Shot) {
  await page.goto("/signup");
  await page.getByLabel("メールアドレス").fill(email);
  await shot("01-signup-request");
  await page.getByRole("button", { name: "確認メールを送る" }).click();
  await expect(
    page.getByRole("heading", { name: "確認メールを送りました" }),
  ).toBeVisible();
  await shot("02-signup-sent");
  await openMailLink(page, email, "判断ナレッジへの新規登録");
  await page.getByLabel("組織名").fill(organizationName);
  await page.getByLabel("氏名").fill(userName);
  await page.getByLabel("パスワード（12 文字以上）").fill(password);
  await page.getByRole("checkbox", { name: /利用規約\s*に同意します/ }).check();
  await page
    .getByRole("checkbox", { name: /プライバシーポリシー\s*に同意します/ })
    .check();
  await shot("03-signup-verify");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page).toHaveURL(/\/signup\/plan$/);
}

async function signUpToConfirmation(page: Page, email: string, shot: Shot) {
  await signUpAccount(page, email, shot);
  await expect(
    page.getByRole("heading", { name: "プランを選ぶ" }),
  ).toBeVisible();
  await expectCardLayoutAtBothWidths(page, {
    card: ".plan-list > li > .card",
    container: ".plan-choice",
    minTop: 0,
    below: ".session-logout button",
  });
  await shot("04-plan-choice");
  await page.getByRole("button", { name: `${planName} を選ぶ` }).click();
  await expect(page).toHaveURL(/\/signup\/confirm\?plan=standard-test$/);
  await expect(page.locator(".signup-confirmation")).toBeVisible();
  await expect(
    page.getByText(
      "支払いの完了で利用登録が完了し、その日から契約期間が始まります。",
    ),
  ).toBeVisible();
  await shot("05-confirmation");
}

async function startCheckout(page: Page) {
  await page.getByRole("button", { name: "支払いに進む" }).click();
  await page.waitForURL(/\/stub\/checkout\//);
}

test("0: the public legal texts show one title, numbered articles, and the commercial transactions title", async ({
  page,
}) => {
  const titles: [string, string][] = [
    ["/legal/termsOfService", "利用規約"],
    ["/legal/privacyPolicy", "プライバシーポリシー"],
    ["/legal/commercialTransactions", "特定商取引法に基づく表示"],
  ];
  for (const [path, title] of titles) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await capture(page, `legal-${path.split("/").pop() ?? ""}`);
    await expectLegalTitleSpacingAtBothWidths(page);
  }
  await expect(
    page.getByRole("heading", { name: "第1条（適用）" }),
  ).toBeVisible();
  await page.goto("/legal/commercialTransactions");
  await expectLegalTitleOneLineAt375(page);
});

test("0-login: the login page heads the product name and labels the single sign-on field", async ({
  page,
}) => {
  const product = (await (
    await page.request.get("/api/public/product")
  ).json()) as { productName: string };
  expect(product.productName).not.toBe("");
  let releaseProduct = () => {};
  const productHeld = new Promise<void>((resolve) => {
    releaseProduct = resolve;
  });
  await page.route("**/api/public/product", async (route) => {
    await productHeld;
    await route.continue();
  });
  await page.goto("/login");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expect(heading).not.toHaveText("設計判断ライブラリ");
  releaseProduct();
  await expect(heading).toHaveText(product.productName);
  await expect(heading).not.toHaveText("設計判断ライブラリ");
  await expect(
    page.getByLabel("会社のメールアドレス", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("会社のアカウントでログイン")).toHaveCount(0);
});

test("a: sign-up from the mail link to the first business screen", async ({
  page,
}) => {
  const email = uniqueEmail("a");
  await signUpToConfirmation(page, email, (name) => capture(page, name));
  await expect(
    page.getByText("テスト用スタンダードプラン", { exact: true }),
  ).toBeVisible();
  await expect(fieldValue(page, "プラン")).toBeVisible();
  await expect(fieldValue(page, "利用者数")).toHaveText("2 人");
  await expect(fieldValue(page, "AI への相談（1 か月）")).toHaveText("50 回");
  await expect(fieldValue(page, "資料の取り込み（1 か月）")).toHaveText(
    "10 回",
  );
  await expect(fieldValue(page, "税込の総額（1 か月）")).toHaveText("¥11,000");
  await expect(fieldValue(page, "税抜の額（1 か月）")).toHaveText("¥10,000");
  await expect(fieldValue(page, "支払いの時期と方法")).toContainText(
    "利用の開始の前に、毎月、クレジットカードで支払います。",
  );
  await expect(fieldValue(page, "提供の開始")).toContainText(
    "支払いが確認された後、すぐに利用を始められます。",
  );
  await expect(fieldValue(page, "契約期間と自動更新")).toContainText(
    "1 か月ごとの契約で、解約するまで自動的に更新されます。",
  );
  await expect(fieldValue(page, "解約")).toContainText(
    "契約の画面の「支払いと契約を管理・解約」から、決済サービスの画面で解約できます。解約すると自動更新が止まり、支払い済みの期間の末まで使えます。",
  );
  await expect(fieldValue(page, "返金")).toHaveText(
    "支払い済みの料金の返金はありません。",
  );
  await startCheckout(page);
  await capture(page, "07-stub-checkout");
  const loaded = contractLoaded(page);
  await page.getByRole("button", { name: "テストカードで支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=success$/);
  await loaded;
  await expect(fieldValue(page, "状態")).toHaveText("利用中");
  await capture(page, "08-contract-after-payment");
  const dashboard = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/api/dashboard" &&
      response.request().method() === "GET",
  );
  await page.getByRole("link", { name: "ダッシュボード" }).click();
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
  await dashboard;
  await expect(
    page.getByText("判断未記録の相談", { exact: true }),
  ).toBeVisible();
  await capture(page, "09-dashboard");
  await askOneConsultation(page, "利用量を確かめる相談");
  await page.getByRole("link", { name: "利用量", exact: true }).click();
  await expect(page).toHaveURL(/\/usage$/);
  await expect(usageItem(page, "AI への相談")).toContainText("1 / 50 回");
  await capture(page, "10-usage-after-one-consultation");
  for (const path of [
    "/legal/termsOfService",
    "/legal/privacyPolicy",
    "/legal/commercialTransactions",
  ]) {
    await expectLegalTitleSizeMatchesDashboardAtBothWidths(page, path);
  }
  await page.goto("/users");
  await expect(
    page.getByRole("columnheader", { name: "氏名", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Google アカウント" }),
  ).toHaveCount(0);
});

test("b: declined card stops business screens and paying opens them again", async ({
  page,
}) => {
  const email = uniqueEmail("b");
  const situation = "支払いが止まった後の相談";
  await signUpToConfirmation(page, email, noShot);
  await startCheckout(page);
  const loaded = contractLoaded(page);
  await page.getByRole("button", { name: "カード拒否で支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=cancel$/);
  await loaded;
  const notice = page.getByRole("alert").filter({
    hasText: "お支払いに失敗しました",
  });
  await expect(notice).toContainText(
    "支払い方法を更新すると、業務を再開できます。",
  );
  await expect(
    page.getByRole("button", { name: "支払いと契約を管理・解約" }),
  ).toBeVisible();
  await capture(page, "b-01-contract-payment-failed");
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await page.getByRole("textbox", { name: "状況" }).fill(situation);
  await page.getByRole("button", { name: "相談する" }).click();
  const refusal = page.getByRole("alert").filter({
    hasText:
      "この組織の契約の支払いが確認できていないため、この操作はできません。",
  });
  await expect(refusal).toBeVisible();
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await capture(page, "b-02-consultation-refused");
  await page.getByRole("link", { name: "契約の画面を開く" }).click();
  await expect(page).toHaveURL(/\/subscription$/);
  await expect(notice).toContainText(
    "支払い方法を更新すると、業務を再開できます。",
  );
  await expect(
    page.getByRole("button", { name: "未払いの請求書を支払う" }),
  ).toBeVisible();
  await capture(page, "b-03-contract-open-invoice");
  await page.getByRole("button", { name: "未払いの請求書を支払う" }).click();
  await page.waitForURL(/\/stub\/invoice\/[^/]+$/);
  await expect(
    page.getByRole("heading", { name: "Stripe 請求書（スタブ）" }),
  ).toBeVisible();
  await capture(page, "b-04-stub-invoice");
  await page.getByRole("button", { name: "未払いの請求書を支払う" }).click();
  await expect(page.getByText("支払いが完了しました")).toBeVisible();
  await capture(page, "b-05-stub-invoice-paid");
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(/\/subscription$/);
  const reloaded = contractLoaded(page);
  await page.getByRole("link", { name: "契約", exact: true }).click();
  await reloaded;
  await expect(fieldValue(page, "状態")).toHaveText("利用中");
  await expect(notice).toHaveCount(0);
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await page.getByRole("textbox", { name: "状況" }).fill(situation);
  await page.getByRole("button", { name: "相談する" }).click();
  await expect(page).toHaveURL(/\/consultations\/(?!new$)[^/]+$/);
  await expect(
    page.getByRole("heading", { name: "状況", exact: true }),
  ).toBeVisible();
  await expect(page.locator("p").filter({ hasText: situation })).toBeVisible();
  await capture(page, "b-06-consultation-after-payment");
});

test("c: cancellation in the portal shows the end date and keeps business screens open", async ({
  page,
}) => {
  const email = uniqueEmail("c");
  await signUpToConfirmation(page, email, noShot);
  await startCheckout(page);
  const paid = contractLoaded(page);
  await page.getByRole("button", { name: "テストカードで支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=success$/);
  await paid;
  await expect(fieldValue(page, "状態")).toHaveText("利用中");
  await page.getByRole("button", { name: "支払いと契約を管理・解約" }).click();
  const cancelled = contractLoaded(page);
  await page
    .getByRole("button", { name: "サブスクリプションを解約する" })
    .click();
  await expect(page).toHaveURL(/\/subscription/);
  await cancelled;
  await expect(fieldValue(page, "解約")).toHaveText("期間の末で解約");
  await expect(fieldValue(page, "期間の終了日")).toHaveText(/\d{4}年/);
  await capture(page, "c-01-contract-cancel-scheduled");
  await expectTitleSizeMatchesDashboard(page);
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await expect(page).toHaveURL(/\/consultations\/new$/);
  await capture(page, "c-02-consultation-open");
});

test("d: password reset by mail", async ({ page }) => {
  const email = uniqueEmail("d");
  await signUpAccount(page, email, noShot);
  await page.goto("/account-security");
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("button", { name: "ログイン", exact: true }),
  ).toBeVisible();
  await page.goto("/password-reset");
  await expectCardLayoutAtBothWidths(page, { card: ".card", minTop: 16 });
  await expect(
    page.getByRole("button", { name: "再設定のメールを送る" }),
  ).toHaveClass(/\bprimary\b/);
  await page.getByLabel("メールアドレス").fill(email);
  await capture(page, "d-01-password-reset-request");
  await page.getByRole("button", { name: "再設定のメールを送る" }).click();
  await expect(page.getByRole("status")).toContainText(
    "メールを送信しました。受信箱を確認してください。",
  );
  await openMailLink(page, email, "パスワードの再設定");
  await expectCardLayoutAtBothWidths(page, { card: ".card", minTop: 16 });
  await expect(
    page.getByRole("button", { name: "パスワードを設定する" }),
  ).toHaveClass(/\bprimary\b/);
  await page.getByLabel("新しいパスワード（12文字以上）").fill(renewedPassword);
  await page.getByLabel("新しいパスワード（確認）").fill(renewedPassword);
  await page.getByRole("button", { name: "パスワードを設定する" }).click();
  await capture(page, "d-02-password-reset-done");
  await page.goto("/login");
  await page.getByLabel("メール", { exact: true }).fill(email);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(
    page.getByText("メールアドレスまたはパスワードが正しくありません"),
  ).toBeVisible();
  await page.getByLabel("パスワード").fill(renewedPassword);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(page).toHaveURL(/\/(?:signup\/plan)?$/);
});

test("e: two-factor enrollment, logout, login with a code computed in the test", async ({
  page,
}) => {
  const email = uniqueEmail("e");
  await signUpToConfirmation(page, email, noShot);
  await startCheckout(page);
  await page.getByRole("button", { name: "テストカードで支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=success$/);
  await expect(fieldValue(page, "状態")).toHaveText("利用中");
  await page.goto("/account-security");
  await page.getByRole("button", { name: "認証アプリを登録する" }).click();
  const secret = await page.locator("dd code").first().innerText();
  await page
    .getByLabel("認証アプリの 6 桁のコード")
    .fill(totpAt(secret, Date.now() / 1000));
  await capture(page, "e-01-totp-enrollment");
  await expect(
    page.getByRole("button", { name: "登録を完了する" }),
  ).toHaveClass(/\bprimary\b/);
  await page.getByRole("button", { name: "登録を完了する" }).click();
  await expect(page.locator("li code")).toHaveCount(10);
  await capture(page, "e-02-recovery-codes");
  const doneButton = page.getByRole("button", { name: "保存したので完了する" });
  await expect(doneButton).toHaveClass(/\bprimary\b/);
  if (
    await page.locator(".card", { hasText: "二要素認証の無効化" }).isVisible()
  ) {
    const recoveryCard = await boxOf(
      page,
      ".card:has(button:text-is('保存したので完了する'))",
    );
    const disableCard = await boxOf(
      page,
      ".card:has-text('二要素認証の無効化')",
    );
    expect(recoveryCard.y + recoveryCard.height).toBeLessThanOrEqual(
      disableCard.y - 16,
    );
  }
  await doneButton.click();
  await page.goto("/account-security");
  await expect(
    page.getByRole("heading", { level: 1, name: "セキュリティ", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("button", { name: "ログイン", exact: true }),
  ).toBeVisible();
  await page.getByLabel("メール", { exact: true }).fill(email);
  await page.getByLabel("パスワード").fill(password);
  await page.getByRole("button", { name: "ログイン", exact: true }).click();
  await expect(page.getByRole("heading", { name: "認証コード" })).toBeVisible();
  await expectCardLayoutAtBothWidths(page, { card: ".card", minTop: 16 });
  await expect(page.getByRole("button", { name: "確認する" })).toHaveClass(
    /\bprimary\b/,
  );
  await expect(
    page.getByRole("button", { name: "回復コードを使う" }),
  ).not.toHaveClass(/\bprimary\b/);
  await capture(page, "e-03-second-factor");
  await page
    .getByLabel("認証アプリの 6 桁のコード")
    .fill(totpAt(secret, Date.now() / 1000 + 30));
  await page.getByRole("button", { name: "確認する" }).click();
  await expect(page).toHaveURL(/\/(?:signup\/plan)?$/);
  await capture(page, "e-04-logged-in-after-totp");
});

test("f: every screen of the sign-up flow fits 375 px without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const email = uniqueEmail("f");
  await signUpToConfirmation(page, email, async (name) => {
    await capture(page, name);
    await expectNoHorizontalOverflow(page);
  });
  await startCheckout(page);
  await capture(page, "07-stub-checkout");
  await expectNoHorizontalOverflow(page);
  const loaded = contractLoaded(page);
  await page.getByRole("button", { name: "テストカードで支払う" }).click();
  await expect(page).toHaveURL(/\/subscription\?checkout=success$/);
  await loaded;
  await expect(fieldValue(page, "状態")).toHaveText("利用中");
  await capture(page, "08-contract-after-payment");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "メニュー" }).click();
  await askOneConsultation(page, "利用量を確かめる相談");
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "メニュー" }).click();
  await page.getByRole("link", { name: "利用量", exact: true }).click();
  await expect(page).toHaveURL(/\/usage$/);
  await expect(usageItem(page, "AI への相談")).toContainText("1 / 50 回");
  await capture(page, "10-usage-after-one-consultation");
  await expectNoHorizontalOverflow(page);
});
