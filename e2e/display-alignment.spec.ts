import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { submitLogin } from "./session-login";

const password = process.env.E2E_PASSWORD ?? "local-e2e-password";
const shots = process.env.DISPLAY_ALIGNMENT_SHOTS ?? "test-results";
const situation = JSON.parse(
  readFileSync(
    new URL("../data/seed/judgment-cases.json", import.meta.url),
    "utf8",
  ),
)[0].situation as string;

async function login(page: Page) {
  page.setDefaultTimeout(3000);
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "設計判断ライブラリ" }),
  ).toBeVisible();
  await submitLogin(page, "admin@example.test", password);
  await expect(
    page.getByRole("heading", { name: "ダッシュボード" }),
  ).toBeVisible();
}

async function navigate(page: Page, title: string, mobile: boolean) {
  for (const menu of mobile
    ? [page.getByRole("button", { name: "メニュー" })]
    : [])
    await menu.click();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(
    page.getByRole("heading", { name: title, exact: true }),
  ).toBeVisible({ timeout: 3000 });
  await expect(page.getByText("読み込み中", { exact: true })).toHaveCount(0, {
    timeout: 3000,
  });
}

async function checkLabels(labels: Locator) {
  expect(await labels.count()).toBeGreaterThan(0);
  for (const label of await labels.all()) {
    const measurement = await label.evaluate((element) => {
      const style = getComputedStyle(element);
      const range = document.createRange();
      range.selectNodeContents(element);
      return {
        text: element.textContent,
        height: element.getBoundingClientRect().height,
        lineHeight: Number.parseFloat(style.lineHeight),
        lines: range.getClientRects().length,
      };
    });
    expect
      .soft(
        Math.abs(measurement.height - measurement.lineHeight),
        `${measurement.text}: single line height`,
      )
      .toBeLessThanOrEqual(1);
    expect
      .soft(measurement.lines, `${measurement.text}: no wrapped text`)
      .toBe(1);
  }
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`display alignment at ${viewport.width}px`, () => {
    test.use({ viewport });
    test("keeps consultation result labels on one line", async ({ page }) => {
      await login(page);
      await navigate(page, "相談", viewport.width === 390);
      await page.getByRole("textbox", { name: "状況" }).fill(situation);
      const similarCasesResponse = page.waitForResponse(
        (response) =>
          response.request().method() === "GET" &&
          /^\/api\/consultations\/[^/]+$/.test(
            new URL(response.url()).pathname,
          ) &&
          response.ok(),
      );
      await page.getByRole("button", { name: "相談する" }).click();
      await similarCasesResponse;
      const similar = page.getByRole("region", { name: "似た判断の事例" });
      await expect(
        similar.locator("dt").filter({ hasText: "似ている点" }).first(),
      ).toBeVisible({ timeout: 3000 });
      await expect(
        similar.locator("dt").filter({ hasText: "原文の引用" }).first(),
      ).toBeVisible();
      await page.screenshot({
        path: join(shots, `consultation-${viewport.width}.png`),
      });
      await checkLabels(similar.locator("dt"));
    });
    test("keeps judgment case list labels on one line", async ({ page }) => {
      await login(page);
      await navigate(page, "判断の事例", viewport.width === 390);
      const labels = page.locator(".cards.cols2 dt");
      await expect(labels.first()).toBeVisible({ timeout: 3000 });
      await checkLabels(labels);
    });
  });
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`aligns user list values at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await login(page);
    await navigate(page, "利用者", viewport.width === 390);
    const table = page.locator(".user-list-table");
    await expect(table.locator("tbody tr").first()).toBeVisible({
      timeout: 3000,
    });
    await page.screenshot({
      path: join(shots, `user-list-${viewport.width}.png`),
    });
    const positions = await table.evaluate((element) => {
      const textX = (node: Element) => {
        const range = document.createRange();
        const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const text = walker.nextNode();
        range.selectNodeContents(text ?? node);
        return range.getBoundingClientRect().x;
      };
      const valueX = (cell: Element) => {
        const child = cell.firstElementChild;
        return child instanceof HTMLButtonElement &&
          Number.parseFloat(getComputedStyle(child).borderLeftWidth) > 0
          ? child.getBoundingClientRect().left
          : textX(cell);
      };
      return {
        heading: textX(element.querySelector("thead th") ?? element),
        cells: Array.from(
          element.querySelectorAll("tbody td[data-label]"),
          (cell) => ({
            label: cell.getAttribute("data-label"),
            x: valueX(cell),
            inset: valueX(cell) - cell.getBoundingClientRect().x,
          }),
        ),
      };
    });
    expect(positions.cells.length).toBeGreaterThan(0);
    const name = positions.cells.filter((cell) => cell.label === "氏名")[0];
    const google = positions.cells.filter(
      (cell) => cell.label === "Google アカウント",
    );
    expect(google.length).toBeGreaterThan(0);
    for (const cell of positions.cells) {
      const difference =
        viewport.width === 390
          ? Math.abs(cell.x - name.x)
          : Math.abs(cell.inset - name.inset);
      expect
        .soft(difference, `${cell.label}: value alignment`)
        .toBeLessThanOrEqual(1);
    }
    for (const heading of viewport.width === 1280 ? [positions.heading] : [])
      expect
        .soft(
          Math.abs(name.x - heading),
          "氏名: name button text versus heading text",
        )
        .toBeLessThanOrEqual(1);
  });
}
