import type { Page } from "@playwright/test";

export function rowWithCell(page: Page, text: string) {
  return page
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: text, exact: true }) });
}
