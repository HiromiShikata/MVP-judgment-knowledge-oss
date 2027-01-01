import { Buffer } from "node:buffer";
import { describe, expect, it } from "vitest";
import {
  paidSaasSecretNames,
  paidSaasVarNames,
  productionSettingProblems,
} from "./production-settings.js";

const key = Buffer.alloc(32, 1).toString("base64");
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

const completePaidEnv = (): Record<string, string | undefined> => ({
  PAID_SAAS_ENABLED: "true",
  SECRET_ENCRYPTION_KEY: key,
  STRIPE_SECRET_KEY: "sk_test_value",
  STRIPE_WEBHOOK_SECRET: "whsec_test_value",
  SES_ACCESS_KEY_ID: "AKIATESTVALUE",
  SES_SECRET_ACCESS_KEY: "secret-test-value",
  APP_BASE_URL: "https://app.example.test",
  ERROR_NOTIFICATION_TO: "ops@example.test",
  CONTACT_EMAIL: "contact@example.test",
  SUPER_ADMIN_EMAIL: "admin@example.test",
  STRIPE_TAX_RATE_ID: "txr_1",
  TERMS_OF_SERVICE_VERSION: "2026-01",
  PRIVACY_POLICY_VERSION: "2026-01",
  COMMERCIAL_TRANSACTIONS_VERSION: "2026-01",
  SUBSCRIPTION_PLANS_JSON: JSON.stringify([plan]),
  SES_REGION: "ap-northeast-1",
  MAIL_FROM_ADDRESS: "noreply@example.test",
});

describe("productionSettingProblems", () => {
  it.each([
    {
      name: "flag off with no paid setting needs nothing",
      env: { PAID_SAAS_ENABLED: "false" },
      expected: [],
    },
    {
      name: "flag off ignores a paid secret that is absent",
      env: { PAID_SAAS_ENABLED: "false", SECRET_ENCRYPTION_KEY: "" },
      expected: [],
    },
    {
      name: "flag unset is reported",
      env: {},
      expected: ["PAID_SAAS_ENABLED must be exactly true or false"],
    },
    {
      name: "flag with another value is reported",
      env: { PAID_SAAS_ENABLED: "yes" },
      expected: ["PAID_SAAS_ENABLED must be exactly true or false"],
    },
    {
      name: "flag on with every paid setting present needs nothing",
      env: completePaidEnv(),
      expected: [],
    },
    {
      name: "flag on with an optional endpoint left empty needs nothing",
      env: { ...completePaidEnv(), SES_ENDPOINT_URL: "" },
      expected: [],
    },
    {
      name: "flag on names every missing secret and variable in one message",
      env: {
        ...completePaidEnv(),
        SECRET_ENCRYPTION_KEY: undefined,
        STRIPE_WEBHOOK_SECRET: "  ",
        SES_REGION: "",
      },
      expected: [
        "Missing production secret or variable: SECRET_ENCRYPTION_KEY, STRIPE_WEBHOOK_SECRET, SES_REGION",
      ],
    },
    {
      name: "flag on with a contact email that is not an address is reported",
      env: { ...completePaidEnv(), CONTACT_EMAIL: "contact.example.test" },
      expected: [
        "Invalid production setting: CONTACT_EMAIL must be an email address (PAID_SAAS_ENABLED is true)",
      ],
    },
    {
      name: "flag on with a super admin email that is not an address is reported",
      env: { ...completePaidEnv(), SUPER_ADMIN_EMAIL: "admin.example.test" },
      expected: [
        "Invalid production setting: SUPER_ADMIN_EMAIL must be an email address (PAID_SAAS_ENABLED is true)",
      ],
    },
    {
      name: "flag on without a tax rate id names the variable",
      env: { ...completePaidEnv(), STRIPE_TAX_RATE_ID: undefined },
      expected: ["Missing production secret or variable: STRIPE_TAX_RATE_ID"],
    },
    {
      name: "flag off without a super admin or contact email needs nothing",
      env: { PAID_SAAS_ENABLED: "false" },
      expected: [],
    },
    {
      name: "anthropic matcher without its key is reported even with the flag off",
      env: { PAID_SAAS_ENABLED: "false", CONSULTATION_MATCHER: "anthropic" },
      expected: ["Missing production secret or variable: ANTHROPIC_API_KEY"],
    },
    {
      name: "anthropic matcher with its key and the flag on needs nothing",
      env: {
        ...completePaidEnv(),
        CONSULTATION_MATCHER: "anthropic",
        ANTHROPIC_API_KEY: "anthropic-test-value",
      },
      expected: [],
    },
    {
      name: "flag on with an encryption key that is not 32 bytes is reported without its value",
      env: {
        ...completePaidEnv(),
        SECRET_ENCRYPTION_KEY: Buffer.alloc(16, 1).toString("base64"),
      },
      expected: [
        "Invalid production setting: SECRET_ENCRYPTION_KEY must be base64 of 32 bytes (PAID_SAAS_ENABLED is true)",
      ],
    },
    {
      name: "flag on with an invalid plan list is reported",
      env: { ...completePaidEnv(), SUBSCRIPTION_PLANS_JSON: "[]" },
      expected: [
        "Invalid production setting: SUBSCRIPTION_PLANS_JSON must be a non-empty JSON array (PAID_SAAS_ENABLED is true)",
      ],
    },
  ])("$name", ({ env, expected }) => {
    expect(productionSettingProblems(env)).toEqual(expected);
  });

  it("requires every paid secret and paid variable when the flag is on", () => {
    const env = Object.fromEntries(
      [...paidSaasSecretNames, ...paidSaasVarNames].map((name) => [name, ""]),
    );
    expect(
      productionSettingProblems({ ...env, PAID_SAAS_ENABLED: "true" }),
    ).toEqual([
      `Missing production secret or variable: ${[...paidSaasSecretNames, ...paidSaasVarNames].join(", ")}`,
    ]);
  });
});
