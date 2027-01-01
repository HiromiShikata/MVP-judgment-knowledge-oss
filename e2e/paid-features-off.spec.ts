import { expect, test } from "@playwright/test";

const paidOnlyPaths = [
  "/account-security",
  "/subscription",
  "/usage",
  "/tenant-export",
  "/sso-settings",
  "/audit-log",
];

for (const path of paidOnlyPaths) {
  test(`with the paid features OFF, ${path} opens the login screen`, async ({
    page,
  }) => {
    await page.goto(path);

    await expect(page).toHaveURL(/\/login$/);
  });
}
