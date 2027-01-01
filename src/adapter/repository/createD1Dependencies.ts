import type { AppDependencies } from "../../domain/usecase/adapter-interface/ports.js";
import {
  type PaidSaasEnv,
  parsePaidSaasConfig,
} from "../config/parsePaidSaasConfig.js";
import { AesGcmSecretCipher } from "../external/AesGcmSecretCipher.js";
import { AnthropicConsultationMatchingAdapter } from "../external/AnthropicConsultationMatchingAdapter.js";
import { AnthropicDocumentExtractionAdapter } from "../external/AnthropicDocumentExtractionAdapter.js";
import { createAnthropicMessagesClient } from "../external/AnthropicMessagesClient.js";
import { CryptoTokenGenerator } from "../external/CryptoTokenGenerator.js";
import { GoogleOAuthLoginAdapter } from "../external/GoogleOAuthLoginAdapter.js";
import { OidcAdapter } from "../external/OidcAdapter.js";
import {
  SesMailAdapter,
  type SesMailEnv,
  sesMailConfigFromEnv,
} from "../external/SesMailAdapter.js";
import { StripePaymentAdapter } from "../external/StripePaymentAdapter.js";
import { SystemClock } from "../external/SystemClock.js";
import type { WorkersAiBinding } from "../external/WorkersAiClient.js";
import { WorkersAiConsultationMatchingAdapter } from "../external/WorkersAiConsultationMatchingAdapter.js";
import { WorkersAiDocumentExtractionAdapter } from "../external/WorkersAiDocumentExtractionAdapter.js";
import { Pbkdf2PasswordHasher } from "../security/Pbkdf2PasswordHasher.js";
import { D1AiUsageRepository } from "./D1AiUsageRepository.js";
import { D1AuditLogEntryRepository } from "./D1AuditLogEntryRepository.js";
import { D1ConsultationAttachmentRepository } from "./D1ConsultationAttachmentRepository.js";
import { D1ConsultationRepository } from "./D1ConsultationRepository.js";
import { D1DocumentRepository } from "./D1DocumentRepository.js";
import { D1ErrorNotificationRepository } from "./D1ErrorNotificationRepository.js";
import { D1FeatureFlagRepository } from "./D1FeatureFlagRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
import { D1JudgmentCaseRepository } from "./D1JudgmentCaseRepository.js";
import { D1JudgmentCriterionRepository } from "./D1JudgmentCriterionRepository.js";
import { D1LoginChallengeRepository } from "./D1LoginChallengeRepository.js";
import { D1OidcLoginAttemptRepository } from "./D1OidcLoginAttemptRepository.js";
import { D1OrganizationRepository } from "./D1OrganizationRepository.js";
import { D1PasswordResetRequestRepository } from "./D1PasswordResetRequestRepository.js";
import { D1RoleRepository } from "./D1RoleRepository.js";
import { D1SessionRepository } from "./D1SessionRepository.js";
import { D1SignupRequestRepository } from "./D1SignupRequestRepository.js";
import { D1StripeWebhookEventRepository } from "./D1StripeWebhookEventRepository.js";
import { D1TenantData } from "./D1TenantData.js";
import { D1TenantOidcConnectionRepository } from "./D1TenantOidcConnectionRepository.js";
import { D1TenantRepository } from "./D1TenantRepository.js";
import { D1TenantSubscriptionRepository } from "./D1TenantSubscriptionRepository.js";
import { D1TenantUsageRepository } from "./D1TenantUsageRepository.js";
import { D1TermsAgreementRepository } from "./D1TermsAgreementRepository.js";
import { D1UserRepository } from "./D1UserRepository.js";
import { D1UserTotpFactorRepository } from "./D1UserTotpFactorRepository.js";
import { InMemoryAuditLogEntryRepository } from "./InMemoryAuditLogEntryRepository.js";
import { InMemoryErrorNotificationRepository } from "./InMemoryErrorNotificationRepository.js";
import { InMemoryLoginChallengeRepository } from "./InMemoryLoginChallengeRepository.js";
import { InMemoryOidcLoginAttemptRepository } from "./InMemoryOidcLoginAttemptRepository.js";
import { InMemoryPasswordResetRequestRepository } from "./InMemoryPasswordResetRequestRepository.js";
import { InMemorySignupRequestRepository } from "./InMemorySignupRequestRepository.js";
import { InMemoryStripeWebhookEventRepository } from "./InMemoryStripeWebhookEventRepository.js";
import { InMemoryTenantData } from "./InMemoryTenantData.js";
import { InMemoryTenantOidcConnectionRepository } from "./InMemoryTenantOidcConnectionRepository.js";
import { InMemoryTenantSubscriptionRepository } from "./InMemoryTenantSubscriptionRepository.js";
import { InMemoryTenantUsageRepository } from "./InMemoryTenantUsageRepository.js";
import { InMemoryTermsAgreementRepository } from "./InMemoryTermsAgreementRepository.js";
import { InMemoryUserTotpFactorRepository } from "./InMemoryUserTotpFactorRepository.js";
import { R2FileStorage } from "./R2FileStorage.js";
import { R2LegalDocuments } from "./R2LegalDocuments.js";

export type D1Database = D1DatabaseLike;
export const defaultAiDailyConsultationLimit = 100;
export const defaultAiDailyExtractionLimit = 20;

export const parseAiDailyLimit = (
  name: string,
  value: string | undefined,
  defaultLimit: number,
): number => {
  if (value === undefined) return defaultLimit;
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new Error(
      `${name} must be a positive integer for workers-ai matcher`,
    );
  return Number(value);
};

export type R2Bucket = {
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  put(key: string, value: ArrayBuffer | Uint8Array): Promise<unknown>;
  delete(key: string): Promise<void>;
};
export type WorkerEnv = PaidSaasEnv &
  SesMailEnv & {
    DB: D1Database;
    DOCUMENTS: R2Bucket;
    CONSULTATION_MATCHER?: string;
    CONTACT_EMAIL?: string;
    ANTHROPIC_API_KEY?: string;
    AI?: WorkersAiBinding;
    AI_DAILY_CONSULTATION_LIMIT?: string;
    AI_DAILY_EXTRACTION_LIMIT?: string;
    GOOGLE_CLIENT_ID?: string;
    GOOGLE_CLIENT_SECRET?: string;
    STRIPE_SECRET_KEY?: string;
    STRIPE_WEBHOOK_SECRET?: string;
    STRIPE_TAX_RATE_ID?: string;
    STRIPE_API_BASE_URL?: string;
  };

const paidSaasRepositories = (env: WorkerEnv) =>
  env.PAID_SAAS_ENABLED === "true"
    ? {
        signupRequestRepository: new D1SignupRequestRepository(env.DB),
        termsAgreementRepository: new D1TermsAgreementRepository(env.DB),
        tenantSubscriptionRepository: new D1TenantSubscriptionRepository(
          env.DB,
        ),
        tenantUsageRepository: new D1TenantUsageRepository(env.DB),
        passwordResetRequestRepository: new D1PasswordResetRequestRepository(
          env.DB,
        ),
        userTotpFactorRepository: new D1UserTotpFactorRepository(env.DB),
        loginChallengeRepository: new D1LoginChallengeRepository(env.DB),
        tenantOidcConnectionRepository: new D1TenantOidcConnectionRepository(
          env.DB,
        ),
        oidcLoginAttemptRepository: new D1OidcLoginAttemptRepository(env.DB),
        auditLogEntryRepository: new D1AuditLogEntryRepository(env.DB),
        errorNotificationRepository: new D1ErrorNotificationRepository(env.DB),
        stripeWebhookEventRepository: new D1StripeWebhookEventRepository(
          env.DB,
        ),
        tenantData: new D1TenantData(env.DB),
      }
    : {
        signupRequestRepository: new InMemorySignupRequestRepository(),
        termsAgreementRepository: new InMemoryTermsAgreementRepository(),
        tenantSubscriptionRepository:
          new InMemoryTenantSubscriptionRepository(),
        tenantUsageRepository: new InMemoryTenantUsageRepository(),
        passwordResetRequestRepository:
          new InMemoryPasswordResetRequestRepository(),
        userTotpFactorRepository: new InMemoryUserTotpFactorRepository(),
        loginChallengeRepository: new InMemoryLoginChallengeRepository(),
        tenantOidcConnectionRepository:
          new InMemoryTenantOidcConnectionRepository(),
        oidcLoginAttemptRepository: new InMemoryOidcLoginAttemptRepository(),
        auditLogEntryRepository: new InMemoryAuditLogEntryRepository(),
        errorNotificationRepository: new InMemoryErrorNotificationRepository(),
        stripeWebhookEventRepository:
          new InMemoryStripeWebhookEventRepository(),
        tenantData: new InMemoryTenantData(),
      };

const paidSaasExternals = (env: WorkerEnv) =>
  env.PAID_SAAS_ENABLED === "true"
    ? {
        secretCipher: new AesGcmSecretCipher(env.SECRET_ENCRYPTION_KEY ?? ""),
        mail: new SesMailAdapter(sesMailConfigFromEnv(env)),
        payment: new StripePaymentAdapter({
          secretKey: env.STRIPE_SECRET_KEY ?? "",
          webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? "",
          taxRateId: env.STRIPE_TAX_RATE_ID ?? "",
          apiBaseUrl: env.STRIPE_API_BASE_URL ?? "https://api.stripe.com",
        }),
        oidc: new OidcAdapter(),
      }
    : { secretCipher: null, mail: null, payment: null, oidc: null };

export const createD1Dependencies = (
  env: WorkerEnv,
  ports: {
    consultationMatching?: AppDependencies["consultationMatching"];
    documentExtraction?: AppDependencies["documentExtraction"];
    passwordHasher?: AppDependencies["passwordHasher"];
  } = {},
) => {
  if (
    env.CONSULTATION_MATCHER !== undefined &&
    env.CONSULTATION_MATCHER !== "none" &&
    env.CONSULTATION_MATCHER !== "anthropic" &&
    env.CONSULTATION_MATCHER !== "workers-ai"
  )
    throw new Error(
      `unsupported CONSULTATION_MATCHER: ${env.CONSULTATION_MATCHER}`,
    );
  if (env.CONSULTATION_MATCHER === "anthropic" && !env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY is required for anthropic matcher");
  const paidSaas = parsePaidSaasConfig(env);
  const hasConsultationMatching = "consultationMatching" in ports;
  const hasDocumentExtraction = "documentExtraction" in ports;
  const dependencies: AppDependencies & {
    featureFlagRepository: D1FeatureFlagRepository;
  } = {
    featureFlagRepository: new D1FeatureFlagRepository(env.DB),
    passwordHasher: ports.passwordHasher ?? new Pbkdf2PasswordHasher(),
    userRepository: new D1UserRepository(env.DB),
    roleRepository: new D1RoleRepository(env.DB),
    tenantRepository: new D1TenantRepository(env.DB),
    sessionRepository: new D1SessionRepository(env.DB),
    organizationRepository: new D1OrganizationRepository(env.DB),
    judgmentCaseRepository: new D1JudgmentCaseRepository(env.DB),
    judgmentCriterionRepository: new D1JudgmentCriterionRepository(env.DB),
    documentRepository: new D1DocumentRepository(env.DB),
    consultationRepository: new D1ConsultationRepository(env.DB),
    consultationAttachmentRepository: new D1ConsultationAttachmentRepository(
      env.DB,
    ),
    fileStorage: new R2FileStorage(env.DOCUMENTS),
    documentExtraction: hasDocumentExtraction
      ? (ports.documentExtraction ?? null)
      : null,
    consultationMatching: hasConsultationMatching
      ? (ports.consultationMatching ?? null)
      : null,
    googleLogin: null,
    ...paidSaasRepositories(env),
    clock: new SystemClock(),
    tokenGenerator: new CryptoTokenGenerator(),
    legalDocuments: new R2LegalDocuments(env.DOCUMENTS, paidSaas.legalVersions),
    paidSaas,
    contactEmail: env.CONTACT_EMAIL?.trim() || null,
    ...paidSaasExternals(env),
  } satisfies AppDependencies & {
    featureFlagRepository: D1FeatureFlagRepository;
  };
  if (!hasConsultationMatching && env.CONSULTATION_MATCHER === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey)
      throw new Error("ANTHROPIC_API_KEY is required for anthropic matcher");
    const client = createAnthropicMessagesClient(apiKey);
    dependencies.consultationMatching =
      new AnthropicConsultationMatchingAdapter(client);
    if (!hasDocumentExtraction)
      dependencies.documentExtraction = new AnthropicDocumentExtractionAdapter(
        client,
      );
  }
  if (env.CONSULTATION_MATCHER === "workers-ai") {
    if (!env.AI)
      throw new Error(
        "AI binding is required for workers-ai consultation matcher",
      );
    const consultationLimit = parseAiDailyLimit(
      "AI_DAILY_CONSULTATION_LIMIT",
      env.AI_DAILY_CONSULTATION_LIMIT,
      defaultAiDailyConsultationLimit,
    );
    const extractionLimit = parseAiDailyLimit(
      "AI_DAILY_EXTRACTION_LIMIT",
      env.AI_DAILY_EXTRACTION_LIMIT,
      defaultAiDailyExtractionLimit,
    );
    const usageRepository = new D1AiUsageRepository(env.DB);
    if (!hasConsultationMatching)
      dependencies.consultationMatching =
        new WorkersAiConsultationMatchingAdapter({
          ai: env.AI,
          usageRepository,
          dailyLimit: consultationLimit,
          now: () => new Date(),
        });
    if (!hasDocumentExtraction)
      dependencies.documentExtraction = new WorkersAiDocumentExtractionAdapter({
        ai: env.AI,
        usageRepository,
        dailyLimit: extractionLimit,
        now: () => new Date(),
      });
  }
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
    dependencies.googleLogin = new GoogleOAuthLoginAdapter({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      fetch,
    });
  return dependencies;
};
