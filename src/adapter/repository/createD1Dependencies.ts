import type { AppDependencies } from "../../domain/usecase/adapter-interface/ports.js";
import { AnthropicConsultationMatchingAdapter } from "../external/AnthropicConsultationMatchingAdapter.js";
import { AnthropicDocumentExtractionAdapter } from "../external/AnthropicDocumentExtractionAdapter.js";
import { createAnthropicMessagesClient } from "../external/AnthropicMessagesClient.js";
import { GoogleOAuthLoginAdapter } from "../external/GoogleOAuthLoginAdapter.js";
import { Pbkdf2PasswordHasher } from "../security/Pbkdf2PasswordHasher.js";
import { D1ConsultationAttachmentRepository } from "./D1ConsultationAttachmentRepository.js";
import { D1ConsultationRepository } from "./D1ConsultationRepository.js";
import { D1DocumentRepository } from "./D1DocumentRepository.js";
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
): AppDependencies => {
  if (env.CONSULTATION_MATCHER === "anthropic" && !env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY is required for anthropic matcher");
  const hasConsultationMatching = "consultationMatching" in ports;
  const hasDocumentExtraction = "documentExtraction" in ports;
  const dependencies: AppDependencies = {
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
  } satisfies AppDependencies;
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
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
    dependencies.googleLogin = new GoogleOAuthLoginAdapter({
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      fetch,
    });
  return dependencies;
};
