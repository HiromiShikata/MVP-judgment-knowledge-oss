import { pathToFileURL } from "node:url";
import {
  isEmailAddress,
  parsePaidSaasConfig,
} from "../src/adapter/config/parsePaidSaasConfig.js";
import { sesMailConfigFromEnv } from "../src/adapter/external/SesMailAdapter.js";

export type ProductionEnv = Record<string, string | undefined>;

export const paidSaasSecretNames = [
  "SECRET_ENCRYPTION_KEY",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "SES_ACCESS_KEY_ID",
  "SES_SECRET_ACCESS_KEY",
] as const;

export const anthropicSecretName = "ANTHROPIC_API_KEY";

export const paidSaasVarNames = [
  "APP_BASE_URL",
  "ERROR_NOTIFICATION_TO",
  "CONTACT_EMAIL",
  "SUPER_ADMIN_EMAIL",
  "STRIPE_TAX_RATE_ID",
  "TERMS_OF_SERVICE_VERSION",
  "PRIVACY_POLICY_VERSION",
  "COMMERCIAL_TRANSACTIONS_VERSION",
  "SUBSCRIPTION_PLANS_JSON",
  "SES_REGION",
  "MAIL_FROM_ADDRESS",
] as const;

export const productionVarNames = [
  "PRODUCT_NAME",
  "PAID_SAAS_ENABLED",
  "TENANT_DATA_DELETION_ENABLED",
  "SES_ENDPOINT_URL",
  "CONSULTATION_MATCHER",
  "AI_DAILY_CONSULTATION_LIMIT",
  "AI_DAILY_EXTRACTION_LIMIT",
  ...paidSaasVarNames,
] as const;

export const productionSecretNames = [
  ...paidSaasSecretNames,
  anthropicSecretName,
] as const;

export const isPaidSaasEnabled = (env: ProductionEnv): boolean =>
  env.PAID_SAAS_ENABLED === "true";

export const usesAnthropicMatcher = (env: ProductionEnv): boolean =>
  env.CONSULTATION_MATCHER === "anthropic";

export const productionSecretNamesFor = (env: ProductionEnv): string[] => [
  ...(isPaidSaasEnabled(env) ? paidSaasSecretNames : []),
  ...(usesAnthropicMatcher(env) ? [anthropicSecretName] : []),
];

const isSet = (env: ProductionEnv, name: string): boolean =>
  (env[name] ?? "").trim() !== "";

export const productionSettingProblems = (env: ProductionEnv): string[] => {
  if (env.PAID_SAAS_ENABLED !== "true" && env.PAID_SAAS_ENABLED !== "false")
    return ["PAID_SAAS_ENABLED must be exactly true or false"];
  const missing = [
    ...productionSecretNamesFor(env),
    ...(isPaidSaasEnabled(env) ? paidSaasVarNames : []),
  ].filter((name) => !isSet(env, name));
  if (missing.length > 0)
    return [`Missing production secret or variable: ${missing.join(", ")}`];
  if (env.CONSULTATION_MATCHER === "workers-ai") {
    for (const name of [
      "AI_DAILY_CONSULTATION_LIMIT",
      "AI_DAILY_EXTRACTION_LIMIT",
    ]) {
      const value = env[name];
      if (
        value !== undefined &&
        (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value)))
      )
        return [`${name} must be a positive integer for workers-ai matcher`];
    }
  }
  if (!isPaidSaasEnabled(env)) return [];
  try {
    parsePaidSaasConfig(env);
    sesMailConfigFromEnv(env);
    const superAdminEmail = (env.SUPER_ADMIN_EMAIL ?? "").trim();
    if (!isEmailAddress(superAdminEmail))
      throw new Error(
        "SUPER_ADMIN_EMAIL must be an email address (PAID_SAAS_ENABLED is true)",
      );
    return [];
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return [`Invalid production setting: ${reason}`];
  }
};

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const problems = productionSettingProblems(process.env);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exit(1);
  }
  console.log(
    "Production settings are complete for the PAID_SAAS_ENABLED value.",
  );
}
