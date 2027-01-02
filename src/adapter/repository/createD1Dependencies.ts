import type { AppDependencies } from "../../domain/usecase/adapter-interface/ports.js";
import { AnthropicConsultationMatchingAdapter } from "../external/AnthropicConsultationMatchingAdapter.js";
import { AnthropicDocumentExtractionAdapter } from "../external/AnthropicDocumentExtractionAdapter.js";
import { createAnthropicMessagesClient } from "../external/AnthropicMessagesClient.js";
import { GoogleOAuthLoginAdapter } from "../external/GoogleOAuthLoginAdapter.js";
import type { WorkersAiBinding } from "../external/WorkersAiClient.js";
import { WorkersAiConsultationMatchingAdapter } from "../external/WorkersAiConsultationMatchingAdapter.js";
import { WorkersAiDocumentExtractionAdapter } from "../external/WorkersAiDocumentExtractionAdapter.js";
import { Pbkdf2PasswordHasher } from "../security/Pbkdf2PasswordHasher.js";
import { D1AiUsageRepository } from "./D1AiUsageRepository.js";
import { D1ConsultationAttachmentRepository } from "./D1ConsultationAttachmentRepository.js";
import { D1ConsultationRepository } from "./D1ConsultationRepository.js";
import { D1DocumentRepository } from "./D1DocumentRepository.js";
import { D1FeatureFlagRepository } from "./D1FeatureFlagRepository.js";
import type { D1DatabaseLike } from "./D1JudgmentCaseRepository.js";
import { D1JudgmentCaseRepository } from "./D1JudgmentCaseRepository.js";
import { D1JudgmentCriterionRepository } from "./D1JudgmentCriterionRepository.js";
import { D1OrganizationRepository } from "./D1OrganizationRepository.js";
import { D1RoleRepository } from "./D1RoleRepository.js";
import { D1SessionRepository } from "./D1SessionRepository.js";
import { D1TenantRepository } from "./D1TenantRepository.js";
import { D1UserRepository } from "./D1UserRepository.js";
import { R2FileStorage } from "./R2FileStorage.js";

export type D1Database = D1DatabaseLike;
export const defaultAiDailyConsultationLimit = 100;
export const defaultAiDailyExtractionLimit = 20;

export const parseAiDailyLimit = (
  name: string,
  value: string | undefined,
  defaultLimit: number,
): number => {
  if (value === undefined || value === "") return defaultLimit;
  if (!/^[1-9][0-9]*$/.test(value))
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
export type WorkerEnv = {
  DB: D1Database;
  DOCUMENTS: R2Bucket;
  CONSULTATION_MATCHER?: string;
  ANTHROPIC_API_KEY?: string;
  AI?: WorkersAiBinding;
  AI_DAILY_CONSULTATION_LIMIT?: string;
  AI_DAILY_EXTRACTION_LIMIT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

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
  };
  if (!hasConsultationMatching && env.CONSULTATION_MATCHER === "anthropic") {
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey)
      throw new Error("ANTHROPIC_API_KEY is required for anthropic matcher");
    const client = createAnthropicMessagesClient(apiKey);
    const usageRepository = new D1AiUsageRepository(env.DB);
    dependencies.consultationMatching =
      new AnthropicConsultationMatchingAdapter(client, {
        usageRepository,
        dailyLimit: parseAiDailyLimit(
          "AI_DAILY_CONSULTATION_LIMIT",
          env.AI_DAILY_CONSULTATION_LIMIT,
          defaultAiDailyConsultationLimit,
        ),
        now: () => new Date(),
      });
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
    const usageRepository = new D1AiUsageRepository(env.DB);
    if (!hasConsultationMatching)
      dependencies.consultationMatching =
        new WorkersAiConsultationMatchingAdapter({
          ai: env.AI,
          usageRepository,
          dailyLimit: parseAiDailyLimit(
            "AI_DAILY_CONSULTATION_LIMIT",
            env.AI_DAILY_CONSULTATION_LIMIT,
            defaultAiDailyConsultationLimit,
          ),
          now: () => new Date(),
        });
    if (!hasDocumentExtraction)
      dependencies.documentExtraction = new WorkersAiDocumentExtractionAdapter({
        ai: env.AI,
        usageRepository,
        dailyLimit: parseAiDailyLimit(
          "AI_DAILY_EXTRACTION_LIMIT",
          env.AI_DAILY_EXTRACTION_LIMIT,
          defaultAiDailyExtractionLimit,
        ),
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
