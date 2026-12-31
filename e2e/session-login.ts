import type { Page } from "@playwright/test";

export async function submitLogin(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel("メール").fill(email);
  await page.getByLabel("パスワード").fill(password);
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/session",
    ),
    page.getByRole("button", { name: "ログイン", exact: true }).click(),
  ]);
}

export async function submitLoginToDashboard(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel("メール").fill(email);
  await page.getByLabel("パスワード").fill(password);
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === "POST" &&
        new URL(response.url()).pathname === "/api/session",
    ),
    page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        new URL(response.url()).pathname === "/api/session" &&
        response.ok(),
    ),
    page.getByRole("button", { name: "ログイン", exact: true }).click(),
  ]);
}
