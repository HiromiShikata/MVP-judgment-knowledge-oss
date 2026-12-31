import { expect, type Locator, type Page } from "@playwright/test";

export async function clickAndExpectResponse(
  page: Page,
  button: Locator,
  method: "POST" | "PUT" | "DELETE",
  pathname: RegExp,
  status?: number,
): Promise<void> {
  const response = page.waitForResponse(
    (candidate) =>
      candidate.request().method() === method &&
      pathname.test(new URL(candidate.url()).pathname),
  );
  await button.click();
  const result = await response;
  if (status === undefined) {
    expect(result.ok()).toBe(true);
  } else {
    expect(result.status()).toBe(status);
  }
}
