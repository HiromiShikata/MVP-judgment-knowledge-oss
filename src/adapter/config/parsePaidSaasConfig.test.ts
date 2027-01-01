import { describe, expect, it } from "vitest";
import {
  type PaidSaasEnv,
  parsePaidSaasConfig,
} from "./parsePaidSaasConfig.js";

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
const validEnv: PaidSaasEnv = {
  PAID_SAAS_ENABLED: "true",
  SUBSCRIPTION_PLANS_JSON: JSON.stringify([plan]),
  APP_BASE_URL: "https://app.example.test",
  ERROR_NOTIFICATION_TO: "ops@example.test",
  CONTACT_EMAIL: "contact@example.test",
  TENANT_DATA_DELETION_ENABLED: "true",
  SECRET_ENCRYPTION_KEY: key,
  TERMS_OF_SERVICE_VERSION: "2026-01",
  PRIVACY_POLICY_VERSION: "2026-01",
  COMMERCIAL_TRANSACTIONS_VERSION: "2026-01",
};

describe("parsePaidSaasConfig", () => {
  it.each<{ name: string; env: PaidSaasEnv; throws: string | null }>([
    { name: "flag missing needs nothing new", env: {}, throws: null },
    {
      name: "flag false ignores invalid plans",
      env: { PAID_SAAS_ENABLED: "false", SUBSCRIPTION_PLANS_JSON: "{" },
      throws: null,
    },
    { name: "complete configuration is accepted", env: validEnv, throws: null },
    {
      name: "missing APP_BASE_URL names the variable",
      env: { ...validEnv, APP_BASE_URL: undefined },
      throws: "APP_BASE_URL",
    },
    {
      name: "relative APP_BASE_URL names the variable",
      env: { ...validEnv, APP_BASE_URL: "/relative" },
      throws: "APP_BASE_URL",
    },
    {
      name: "invalid plan JSON names the variable",
      env: { ...validEnv, SUBSCRIPTION_PLANS_JSON: "[" },
      throws: "SUBSCRIPTION_PLANS_JSON",
    },
    {
      name: "empty plan list names the variable",
      env: { ...validEnv, SUBSCRIPTION_PLANS_JSON: "[]" },
      throws: "SUBSCRIPTION_PLANS_JSON",
    },
    {
      name: "plan with a fractional price names the variable",
      env: {
        ...validEnv,
        SUBSCRIPTION_PLANS_JSON: JSON.stringify([
          { ...plan, priceTaxIncludedYen: 1.5 },
        ]),
      },
      throws: "SUBSCRIPTION_PLANS_JSON",
    },
    {
      name: "missing secret key names the variable",
      env: { ...validEnv, SECRET_ENCRYPTION_KEY: undefined },
      throws: "SECRET_ENCRYPTION_KEY",
    },
    {
      name: "secret key of 16 bytes names the variable",
      env: {
        ...validEnv,
        SECRET_ENCRYPTION_KEY: Buffer.alloc(16).toString("base64"),
      },
      throws: "SECRET_ENCRYPTION_KEY",
    },
    {
      name: "missing contact email names the variable",
      env: { ...validEnv, CONTACT_EMAIL: " " },
      throws: "CONTACT_EMAIL",
    },
    {
      name: "contact email without an at sign names the variable",
      env: { ...validEnv, CONTACT_EMAIL: "contact.example.test" },
      throws: "CONTACT_EMAIL",
    },
    {
      name: "missing terms version names the variable",
      env: { ...validEnv, TERMS_OF_SERVICE_VERSION: "" },
      throws: "TERMS_OF_SERVICE_VERSION",
    },
  ])("$name", ({ env, throws }) => {
    if (throws === null) {
      expect(() => parsePaidSaasConfig(env)).not.toThrow();
      return;
    }
    expect(() => parsePaidSaasConfig(env)).toThrow(throws);
  });

  it.each<{ name: string; env: PaidSaasEnv; productName: string }>([
    {
      name: "PRODUCT_NAME missing uses the default",
      env: {},
      productName: "判断ナレッジ",
    },
    {
      name: "blank PRODUCT_NAME uses the default",
      env: { PRODUCT_NAME: "  " },
      productName: "判断ナレッジ",
    },
    {
      name: "PRODUCT_NAME is trimmed",
      env: { PRODUCT_NAME: " テスト製品 " },
      productName: "テスト製品",
    },
    {
      name: "PRODUCT_NAME applies when the paid SaaS is disabled",
      env: { PAID_SAAS_ENABLED: "false", PRODUCT_NAME: "テスト製品" },
      productName: "テスト製品",
    },
    {
      name: "PRODUCT_NAME applies when the paid SaaS is enabled",
      env: { ...validEnv, PRODUCT_NAME: "テスト製品" },
      productName: "テスト製品",
    },
  ])("$name", ({ env, productName }) => {
    expect(parsePaidSaasConfig(env).productName).toBe(productName);
  });

  it("yields the contact email when the paid SaaS is disabled and it is set", () => {
    expect(
      parsePaidSaasConfig({
        PAID_SAAS_ENABLED: "false",
        CONTACT_EMAIL: " contact@example.test ",
      }).contactEmail,
    ).toBe("contact@example.test");
    expect(
      parsePaidSaasConfig({ PAID_SAAS_ENABLED: "false" }).contactEmail,
    ).toBe(null);
  });

  it("yields the plans, the URL and the optional settings when enabled", () => {
    expect(parsePaidSaasConfig(validEnv)).toEqual({
      enabled: true,
      productName: "判断ナレッジ",
      plans: [plan],
      appBaseUrl: "https://app.example.test",
      errorNotificationTo: "ops@example.test",
      contactEmail: "contact@example.test",
      tenantDataDeletionEnabled: true,
      legalVersions: {
        termsOfService: "2026-01",
        privacyPolicy: "2026-01",
        commercialTransactions: "2026-01",
      },
    });
  });
});
