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
  signupRequestRepository: import("./repository/SignupRequestRepository.js").SignupRequestRepository;
  termsAgreementRepository: import("./repository/TermsAgreementRepository.js").TermsAgreementRepository;
  tenantSubscriptionRepository: import("./repository/TenantSubscriptionRepository.js").TenantSubscriptionRepository;
  tenantUsageRepository: import("./repository/TenantUsageRepository.js").TenantUsageRepository;
  passwordResetRequestRepository: import("./repository/PasswordResetRequestRepository.js").PasswordResetRequestRepository;
  userTotpFactorRepository: import("./repository/UserTotpFactorRepository.js").UserTotpFactorRepository;
  loginChallengeRepository: import("./repository/LoginChallengeRepository.js").LoginChallengeRepository;
  tenantOidcConnectionRepository: import("./repository/TenantOidcConnectionRepository.js").TenantOidcConnectionRepository;
  oidcLoginAttemptRepository: import("./repository/OidcLoginAttemptRepository.js").OidcLoginAttemptRepository;
  auditLogEntryRepository: import("./repository/AuditLogEntryRepository.js").AuditLogEntryRepository;
  errorNotificationRepository: import("./repository/ErrorNotificationRepository.js").ErrorNotificationRepository;
  stripeWebhookEventRepository: import("./repository/StripeWebhookEventRepository.js").StripeWebhookEventRepository;
  tenantData: import("./repository/TenantDataRepository.js").TenantDataPort;
  clock: import("./paidSaasPorts.js").Clock;
  tokenGenerator: import("./paidSaasPorts.js").TokenGenerator;
  secretCipher: import("./paidSaasPorts.js").SecretCipher | null;
  mail: import("./paidSaasPorts.js").MailPort | null;
  payment: import("./paidSaasPorts.js").PaymentPort | null;
  oidc: import("./paidSaasPorts.js").OidcPort | null;
  legalDocuments: import("./paidSaasPorts.js").LegalDocumentPort;
  paidSaas: import("./paidSaasPorts.js").PaidSaasConfig;
  contactEmail: string | null;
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
