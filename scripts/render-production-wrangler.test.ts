import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { paidSaasSecretNames } from "./production-settings.js";
import { renderProductionWranglerToml } from "./render-production-wrangler.js";

const source = readFileSync("wrangler.toml", "utf8");
const key = Buffer.from(new Uint8Array(32).fill(1)).toString("base64");
const plan = {
  code: "standard",
  name: "標準",
  description: "説明",
  priceTaxIncludedYen: 11000,
  priceTaxExcludedYen: 10000,
  stripePriceId: "price_1",
  userLimit: 5,
  consultationLimitPerPeriod: 100,
  documentExtractionLimitPerPeriod: 10,
};

const paidEnv = (): Record<string, string | undefined> => ({
  PRODUCTION_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000001",
  PAID_SAAS_ENABLED: "true",
  SECRET_ENCRYPTION_KEY: key,
  STRIPE_SECRET_KEY: "sk_test_value",
  STRIPE_WEBHOOK_SECRET: "whsec_test_value",
  SES_ACCESS_KEY_ID: "AKIATESTVALUE",
  SES_SECRET_ACCESS_KEY: "secret-test-value",
  APP_BASE_URL: "https://app.example.test",
  ERROR_NOTIFICATION_TO: "ops@example.test",
  TERMS_OF_SERVICE_VERSION: "2026-01",
  PRIVACY_POLICY_VERSION: "2026-01",
  COMMERCIAL_TRANSACTIONS_VERSION: "2026-01",
  SUBSCRIPTION_PLANS_JSON: JSON.stringify([plan]),
  SES_REGION: "ap-northeast-1",
  MAIL_FROM_ADDRESS: "noreply@example.test",
  SES_ENDPOINT_URL: "https://email.example.test",
  CONTACT_EMAIL: "contact@example.test",
  SUPER_ADMIN_EMAIL: "admin@example.test",
  STRIPE_TAX_RATE_ID: "txr_1",
  CONSULTATION_MATCHER: "anthropic",
  ANTHROPIC_API_KEY: "anthropic-test-value",
});

describe("renderProductionWranglerToml", () => {
  it("replaces the D1 id and writes every production var when the flag is on", () => {
    const rendered = renderProductionWranglerToml(source, paidEnv());

    expect(rendered).toContain(
      'database_id = "00000000-0000-4000-8000-000000000001"',
    );
    expect(rendered).not.toContain('database_id = "local-development"');
    expect(rendered).toContain('APP_BASE_URL = "https://app.example.test"');
    expect(rendered).toContain('PAID_SAAS_ENABLED = "true"');
    expect(
      rendered.endsWith('MAIL_FROM_ADDRESS = "noreply@example.test"\n'),
    ).toBe(true);
  });

  it("routes the production custom domain taken from APP_BASE_URL", () => {
    const rendered = renderProductionWranglerToml(source, paidEnv());

    expect(rendered).toContain(
      '[[routes]]\npattern = "app.example.test"\ncustom_domain = true\n',
    );
    expect(rendered.indexOf("[[routes]]")).toBeLessThan(
      rendered.indexOf("\n[vars]\n"),
    );
  });

  it("writes the matcher and the contact settings as Worker vars without the anthropic key", () => {
    const rendered = renderProductionWranglerToml(source, paidEnv());

    expect(rendered).toContain('CONSULTATION_MATCHER = "anthropic"');
    expect(rendered).toContain('CONTACT_EMAIL = "contact@example.test"');
    expect(rendered).toContain('SUPER_ADMIN_EMAIL = "admin@example.test"');
    expect(rendered).toContain('STRIPE_TAX_RATE_ID = "txr_1"');
    expect(rendered).not.toContain("anthropic-test-value");
    expect(rendered).not.toContain("ANTHROPIC_API_KEY");
  });

  it("renders no custom domain route when APP_BASE_URL is empty", () => {
    const rendered = renderProductionWranglerToml(source, {
      PRODUCTION_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000001",
      PAID_SAAS_ENABLED: "false",
    });

    expect(rendered).not.toContain("[[routes]]");
  });

  it("renders no paid secret and no paid value when the flag is off and they are absent", () => {
    const rendered = renderProductionWranglerToml(source, {
      PRODUCTION_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000001",
      PAID_SAAS_ENABLED: "false",
    });

    expect(rendered).toContain('PAID_SAAS_ENABLED = "false"');
    expect(rendered).toContain('SUBSCRIPTION_PLANS_JSON = ""');
    expect(rendered).not.toContain("undefined");
    for (const name of [...paidSaasSecretNames]) {
      expect(rendered).not.toContain(name);
    }
  });

  it("writes the configured product name as a Worker var", () => {
    const rendered = renderProductionWranglerToml(source, {
      PRODUCTION_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000001",
      PAID_SAAS_ENABLED: "false",
      PRODUCT_NAME: "テスト製品",
    });

    expect(rendered).toContain('PRODUCT_NAME = "テスト製品"');
  });

  it.each([
    {
      name: "a missing D1 id",
      env: { ...paidEnv(), PRODUCTION_D1_DATABASE_ID: "" },
      expectedError:
        "Missing production configuration: PRODUCTION_D1_DATABASE_ID",
    },
    {
      name: "a missing paid variable while the flag is on",
      env: { ...paidEnv(), APP_BASE_URL: undefined },
      expectedError: "Missing production secret or variable: APP_BASE_URL",
    },
    {
      name: "a missing paid secret while the flag is on",
      env: { ...paidEnv(), STRIPE_WEBHOOK_SECRET: undefined },
      expectedError:
        "Missing production secret or variable: STRIPE_WEBHOOK_SECRET",
    },
    {
      name: "an anthropic matcher without its key",
      env: { ...paidEnv(), ANTHROPIC_API_KEY: undefined },
      expectedError: "Missing production secret or variable: ANTHROPIC_API_KEY",
    },
    {
      name: "a missing tax rate id while the flag is on",
      env: { ...paidEnv(), STRIPE_TAX_RATE_ID: undefined },
      expectedError:
        "Missing production secret or variable: STRIPE_TAX_RATE_ID",
    },
    {
      name: "a flag with no value",
      env: { ...paidEnv(), PAID_SAAS_ENABLED: undefined },
      expectedError: "PAID_SAAS_ENABLED must be exactly true or false",
    },
  ])("fails with $name", ({ env, expectedError }) => {
    expect(() => renderProductionWranglerToml(source, env)).toThrow(
      expectedError,
    );
  });
});
