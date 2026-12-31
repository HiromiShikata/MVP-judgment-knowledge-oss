import { randomUUID } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";
import { rowWithCell } from "./table-row";
import { clickAndExpectResponse } from "./write-response";

const tenantOwner = {
  email: "owner@example.test",
  password: process.env.E2E_PASSWORD ?? "local-e2e-password",
};
const noMembershipNotice = "判断の記録には";
const loadFailureText = "判断記録の読み込み失敗テスト";

type OrganizationGroup = "所属組織" | "閲覧できる組織";

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
  await submitLogin(page, email, password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function switchUser(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
  await submitLogin(page, email, password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function createOrganization(page: Page, name: string) {
  await page.getByRole("link", { name: "組織", exact: true }).click();
  await page.getByRole("button", { name: "追加", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("組織名").fill(name);
  await dialog.getByRole("button", { name: "追加", exact: true }).click();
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

async function issueUser(
  page: Page,
  input: {
    email: string;
    name: string;
    role: string;
    password: string;
    organizationName: string;
    groups: OrganizationGroup[];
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
  for (const groupName of input.groups)
    await dialog
      .getByRole("group", { name: groupName })
      .getByLabel(input.organizationName)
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

async function setUpUser(
  page: Page,
  input: { withMembership: boolean },
): Promise<void> {
  const id = randomUUID().slice(0, 8);
  const organizationName = `判断記録所属${id}`;
  const roleName = `判断記録担当${id}`;
  const email = `membership-${id}@example.test`;
  const password = `membership-${id}-password`;
  await login(page, tenantOwner.email, tenantOwner.password);
  await createOrganization(page, organizationName);
  await createRole(page, roleName, [
    "相談",
    "判断の記録",
    "判断の事例の閲覧",
    "判断軸の閲覧",
  ]);
  await issueUser(page, {
    email,
    name: `所属確認${id}`,
    role: roleName,
    password,
    organizationName,
    groups: input.withMembership ? ["所属組織", "閲覧できる組織"] : [],
  });
  await switchUser(page, email, password);
}

type MembershipGates = Record<"session" | "organizations", () => void>;

async function holdMembershipRequests(page: Page): Promise<MembershipGates> {
  const gates: MembershipGates = {
    session: () => undefined,
    organizations: () => undefined,
  };
  const released = {
    session: new Promise<void>((resolve) => {
      gates.session = resolve;
    }),
    organizations: new Promise<void>((resolve) => {
      gates.organizations = resolve;
    }),
  };
  for (const name of ["session", "organizations"] as const) {
    await page.route(new RegExp(`/api/${name}$`), async (route) => {
      const response = await route.fetch();
      await released[name];
      await route.fulfill({ response });
    });
  }
  return gates;
}

async function failSessionRequest(page: Page) {
  await page.route(/\/api\/session$/, (route) =>
    route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ error: loadFailureText }),
    }),
  );
}

async function watchNoticeAppearance(page: Page) {
  await page.evaluate((notice) => {
    const watched = window as unknown as { noticeSeen: boolean };
    watched.noticeSeen = false;
    new MutationObserver(() => {
      watched.noticeSeen =
        watched.noticeSeen ||
        Boolean(document.body.textContent?.includes(notice));
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  }, noMembershipNotice);
}

async function noticeEverAppeared(page: Page): Promise<boolean> {
  return page.evaluate(
    () => (window as unknown as { noticeSeen: boolean }).noticeSeen,
  );
}

async function consultWithMembershipRequestsHeld(
  page: Page,
  consultationText: string,
): Promise<MembershipGates> {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page.getByRole("textbox", { name: "状況" }).fill(consultationText);
  const gates = await holdMembershipRequests(page);
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    201,
  );
  await watchNoticeAppearance(page);
  return gates;
}

async function consultWithSessionFailing(page: Page, consultationText: string) {
  await page.getByRole("link", { name: "相談", exact: true }).click();
  await page.getByRole("textbox", { name: "状況" }).fill(consultationText);
  await failSessionRequest(page);
  await clickAndExpectResponse(
    page,
    page.getByRole("button", { name: "相談する" }),
    "POST",
    /^\/api\/consultations$/,
    201,
  );
  await watchNoticeAppearance(page);
}

test("keeps the membership notice hidden for a member while the session is still loading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpUser(page, { withMembership: true });
  const gates = await consultWithMembershipRequestsHeld(
    page,
    "E2E 所属ありの読み込み中",
  );
  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard.getByRole("status")).toHaveText("読み込み中");
  gates.organizations();
  await expect(recordCard.getByRole("status")).toHaveText("読み込み中");
  await expect(recordCard.getByText(noMembershipNotice)).toHaveCount(0);
  expect(await noticeEverAppeared(page)).toBe(false);

  gates.session();
  await expect(recordCard.getByLabel("組織")).toHaveValue(/.+/);
  await expect(
    recordCard.getByRole("textbox", { name: "判断", exact: true }),
  ).toBeVisible();
  expect(await noticeEverAppeared(page)).toBe(false);
});

test("keeps the membership notice hidden for a member while the organizations are still loading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpUser(page, { withMembership: true });
  const gates = await consultWithMembershipRequestsHeld(
    page,
    "E2E 所属ありの組織読み込み中",
  );
  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard.getByRole("status")).toHaveText("読み込み中");
  gates.session();
  await expect(recordCard.getByRole("status")).toHaveText("読み込み中");
  await expect(recordCard.getByText(noMembershipNotice)).toHaveCount(0);
  expect(await noticeEverAppeared(page)).toBe(false);

  gates.organizations();
  await expect(recordCard.getByLabel("組織")).toHaveValue(/.+/);
  await expect(
    recordCard.getByRole("textbox", { name: "判断", exact: true }),
  ).toBeVisible();
  expect(await noticeEverAppeared(page)).toBe(false);
});

test("shows the membership notice to a user without organizations after loading", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpUser(page, { withMembership: false });
  const gates = await consultWithMembershipRequestsHeld(
    page,
    "E2E 所属なしの読み込み中",
  );
  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard.getByRole("status")).toHaveText("読み込み中");
  await expect(recordCard.getByText(noMembershipNotice)).toHaveCount(0);

  gates.session();
  gates.organizations();
  await expect(recordCard.getByText(noMembershipNotice)).toBeVisible();
  await expect(
    recordCard.getByRole("textbox", { name: "判断", exact: true }),
  ).toHaveCount(0);
});

test("shows the load failure instead of the membership notice when the session fails", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await setUpUser(page, { withMembership: true });
  await consultWithSessionFailing(page, "E2E 読み込み失敗の相談");
  const recordCard = page.getByRole("region", { name: "判断の記録" });
  await expect(recordCard.getByRole("alert")).toHaveText(loadFailureText);
  await expect(recordCard.getByText(noMembershipNotice)).toHaveCount(0);
  await expect(
    recordCard.getByRole("textbox", { name: "判断", exact: true }),
  ).toHaveCount(0);
  expect(await noticeEverAppeared(page)).toBe(false);
});
