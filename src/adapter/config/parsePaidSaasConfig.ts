import type { SubscriptionPlan } from "../../domain/entity/SubscriptionPlan.js";
import type {
  LegalVersions,
  PaidSaasConfig,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";
import { decodeSecretEncryptionKey } from "../external/AesGcmSecretCipher.js";

export const defaultProductName = "判断ナレッジ";

export type PaidSaasEnv = {
  PRODUCT_NAME?: string;
  PAID_SAAS_ENABLED?: string;
  SUBSCRIPTION_PLANS_JSON?: string;
  APP_BASE_URL?: string;
  ERROR_NOTIFICATION_TO?: string;
  CONTACT_EMAIL?: string;
  TENANT_DATA_DELETION_ENABLED?: string;
  SECRET_ENCRYPTION_KEY?: string;
  TERMS_OF_SERVICE_VERSION?: string;
  PRIVACY_POLICY_VERSION?: string;
  COMMERCIAL_TRANSACTIONS_VERSION?: string;
};

const fail = (name: string, reason: string): never => {
  throw new Error(`${name} ${reason} (PAID_SAAS_ENABLED is true)`);
};

const requiredString = (env: PaidSaasEnv, name: keyof PaidSaasEnv): string => {
  const value = env[name];
  if (value === undefined || value.trim() === "")
    return fail(name, "is missing");
  return value;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isEmailAddress = (value: string): boolean =>
  emailPattern.test(value);

const requiredEmail = (env: PaidSaasEnv, name: keyof PaidSaasEnv): string => {
  const value = requiredString(env, name).trim();
  if (!isEmailAddress(value)) return fail(name, "must be an email address");
  return value;
};

const requiredUrl = (env: PaidSaasEnv): string => {
  const value = requiredString(env, "APP_BASE_URL");
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:")
      return fail("APP_BASE_URL", "must be an http or https URL");
  } catch {
    return fail("APP_BASE_URL", "must be an absolute URL");
  }
  return value;
};

const plainNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

const parsePlans = (raw: string): SubscriptionPlan[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return fail("SUBSCRIPTION_PLANS_JSON", "must be valid JSON");
  }
  if (!Array.isArray(parsed) || parsed.length === 0)
    return fail("SUBSCRIPTION_PLANS_JSON", "must be a non-empty JSON array");
  return parsed.map((item: unknown): SubscriptionPlan => {
    const plan = item as Record<string, unknown>;
    const isValid =
      typeof item === "object" &&
      item !== null &&
      ["code", "name", "description", "stripePriceId"].every(
        (key) => typeof plan[key] === "string" && plan[key] !== "",
      ) &&
      [
        "priceTaxIncludedYen",
        "priceTaxExcludedYen",
        "userLimit",
        "consultationLimitPerPeriod",
        "documentExtractionLimitPerPeriod",
      ].every((key) => plainNumber(plan[key]));
    if (!isValid)
      return fail(
        "SUBSCRIPTION_PLANS_JSON",
        "has a plan with a missing or invalid field",
      );
    return {
      code: String(plan.code),
      name: String(plan.name),
      description: String(plan.description),
      priceTaxIncludedYen: Number(plan.priceTaxIncludedYen),
      priceTaxExcludedYen: Number(plan.priceTaxExcludedYen),
      stripePriceId: String(plan.stripePriceId),
      userLimit: Number(plan.userLimit),
      consultationLimitPerPeriod: Number(plan.consultationLimitPerPeriod),
      documentExtractionLimitPerPeriod: Number(
        plan.documentExtractionLimitPerPeriod,
      ),
    };
  });
};

export const parsePaidSaasConfig = (env: PaidSaasEnv): PaidSaasConfig => {
  const legalVersions: LegalVersions = {
    termsOfService: env.TERMS_OF_SERVICE_VERSION ?? "",
    privacyPolicy: env.PRIVACY_POLICY_VERSION ?? "",
    commercialTransactions: env.COMMERCIAL_TRANSACTIONS_VERSION ?? "",
  };
  const productName = env.PRODUCT_NAME?.trim() || defaultProductName;
  const errorNotificationTo = env.ERROR_NOTIFICATION_TO?.trim() || null;
  const tenantDataDeletionEnabled = env.TENANT_DATA_DELETION_ENABLED === "true";
  if (env.PAID_SAAS_ENABLED !== "true")
    return {
      enabled: false,
      productName,
      plans: [],
      appBaseUrl: env.APP_BASE_URL ?? "",
      errorNotificationTo,
      contactEmail: env.CONTACT_EMAIL?.trim() || null,
      tenantDataDeletionEnabled,
      legalVersions,
    };
  const key = requiredString(env, "SECRET_ENCRYPTION_KEY");
  try {
    decodeSecretEncryptionKey(key);
  } catch {
    fail("SECRET_ENCRYPTION_KEY", "must be base64 of 32 bytes");
  }
  return {
    enabled: true,
    productName,
    plans: parsePlans(requiredString(env, "SUBSCRIPTION_PLANS_JSON")),
    appBaseUrl: requiredUrl(env),
    errorNotificationTo,
    contactEmail: requiredEmail(env, "CONTACT_EMAIL"),
    tenantDataDeletionEnabled,
    legalVersions: {
      termsOfService: requiredString(env, "TERMS_OF_SERVICE_VERSION"),
      privacyPolicy: requiredString(env, "PRIVACY_POLICY_VERSION"),
      commercialTransactions: requiredString(
        env,
        "COMMERCIAL_TRANSACTIONS_VERSION",
      ),
    },
  };
};
