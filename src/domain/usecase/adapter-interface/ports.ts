export type ExtractedJudgmentCase = {
  situation: string;
  decision: string;
  reason: string;
  page: number;
  quote: string;
  criteria: string[];
  deciders: { name: string; organization: string }[];
};
export interface DocumentExtractionPort {
  extractJudgmentCases(input: {
    title: string;
    source: { kind: "pdf"; data: Uint8Array } | { kind: "url"; url: string };
  }): Promise<ExtractedJudgmentCase[]>;
}
export type ConsultationMatch = { id: string; similarity: string };
export interface ConsultationMatchingPort {
  rankJudgmentCases(input: {
    situation: string;
    candidates: {
      id: string;
      situation: string;
      decision: string;
      reason: string;
      criteria: string[];
      quote: string;
    }[];
    limit: number;
    attachments: Array<
      | {
          kind: "image";
          mediaType: "image/png" | "image/jpeg" | "image/webp";
          data: Uint8Array;
        }
      | { kind: "csv"; fileName: string; text: string }
    >;
  }): Promise<ConsultationMatch[]>;
}
export interface GoogleLoginPort {
  buildAuthorizationUrl(input: { state: string; redirectUri: string }): string;
  exchangeAuthorizationCode(input: {
    code: string;
    redirectUri: string;
  }): Promise<{ email: string; emailVerified: boolean; name: string }>;
}
export type { PermissionCode } from "../../entity/Permission.js";
export type { Tenant } from "../../entity/Tenant.js";
export type { User } from "../../entity/User.js";
export type AppDependencies = {
  passwordHasher: import("./PasswordHasher.js").PasswordHasher;
  userRepository: import("./repository/UserRepository.js").UserRepository;
  roleRepository: import("./repository/RoleRepository.js").RoleRepository;
  tenantRepository: import("./repository/TenantRepository.js").TenantRepository;
  sessionRepository: import("./repository/SessionRepository.js").SessionRepository;
  organizationRepository: import("./repository/OrganizationRepository.js").OrganizationRepository;
  judgmentCaseRepository: import("./repository/JudgmentCaseRepository.js").JudgmentCaseRepository;
  judgmentCriterionRepository: import("./repository/JudgmentCriterionRepository.js").JudgmentCriterionRepository;
  documentRepository: import("./repository/DocumentRepository.js").DocumentRepository;
  consultationRepository: import("./repository/ConsultationRepository.js").ConsultationRepository;
  consultationAttachmentRepository: import("./repository/ConsultationAttachmentRepository.js").ConsultationAttachmentRepository;
  fileStorage: import("./repository/FileStorage.js").FileStorage;
  documentExtraction: DocumentExtractionPort | null;
  consultationMatching: ConsultationMatchingPort | null;
  googleLogin: GoogleLoginPort | null;
};
