import type {
  AppDependencies,
  ConsultationMatchingPort,
} from "../../domain/usecase/adapter-interface/ports.js";
import { defaultProductName } from "../config/parsePaidSaasConfig.js";
import { InMemoryPasswordHasher } from "../security/InMemoryPasswordHasher.js";
import { InMemoryAuditLogEntryRepository } from "./InMemoryAuditLogEntryRepository.js";
import { InMemoryClock } from "./InMemoryClock.js";
import { InMemoryConsultationAttachmentRepository } from "./InMemoryConsultationAttachmentRepository.js";
import { InMemoryConsultationRepository } from "./InMemoryConsultationRepository.js";
import { InMemoryDocumentRepository } from "./InMemoryDocumentRepository.js";
import { InMemoryErrorNotificationRepository } from "./InMemoryErrorNotificationRepository.js";
import { InMemoryFileStorage } from "./InMemoryFileStorage.js";
import { InMemoryJudgmentCaseRepository } from "./InMemoryJudgmentCaseRepository.js";
import { InMemoryJudgmentCriterionRepository } from "./InMemoryJudgmentCriterionRepository.js";
import { InMemoryLegalDocuments } from "./InMemoryLegalDocuments.js";
import { InMemoryLoginChallengeRepository } from "./InMemoryLoginChallengeRepository.js";
import { InMemoryMailSender } from "./InMemoryMailSender.js";
import { InMemoryOidcLoginAttemptRepository } from "./InMemoryOidcLoginAttemptRepository.js";
import { InMemoryOrganizationRepository } from "./InMemoryOrganizationRepository.js";
import { InMemoryPasswordResetRequestRepository } from "./InMemoryPasswordResetRequestRepository.js";
import { InMemoryRoleRepository } from "./InMemoryRoleRepository.js";
import { InMemorySecretCipher } from "./InMemorySecretCipher.js";
import { InMemorySessionRepository } from "./InMemorySessionRepository.js";
import { InMemorySignupRequestRepository } from "./InMemorySignupRequestRepository.js";
import { InMemoryStripeWebhookEventRepository } from "./InMemoryStripeWebhookEventRepository.js";
import { InMemoryTenantData } from "./InMemoryTenantData.js";
import { InMemoryTenantOidcConnectionRepository } from "./InMemoryTenantOidcConnectionRepository.js";
import { InMemoryTenantRepository } from "./InMemoryTenantRepository.js";
import { InMemoryTenantSubscriptionRepository } from "./InMemoryTenantSubscriptionRepository.js";
import { InMemoryTenantUsageRepository } from "./InMemoryTenantUsageRepository.js";
import { InMemoryTermsAgreementRepository } from "./InMemoryTermsAgreementRepository.js";
import { InMemoryTokenGenerator } from "./InMemoryTokenGenerator.js";
import { InMemoryUserRepository } from "./InMemoryUserRepository.js";
import { InMemoryUserTotpFactorRepository } from "./InMemoryUserTotpFactorRepository.js";

const matcher: ConsultationMatchingPort = {
  async rankJudgmentCases({ situation, candidates, limit }) {
    const q = situation.replace(/\s/gu, "");
    const score = (v: string) => {
      let n = 0;
      for (let i = 0; i < q.length - 1; i += 1)
        if (v.includes(q.slice(i, i + 2))) n += 1;
      return n;
    };
    return candidates
      .map((c) => ({ id: c.id, n: score(c.situation + c.decision + c.reason) }))
      .filter((c) => c.n > 0)
      .sort((a, b) => b.n - a.n || a.id.localeCompare(b.id))
      .slice(0, limit)
      .map((c) => ({ id: c.id, similarity: "" }));
  },
};
export const createInMemoryDependencies = (
  overrides: Partial<AppDependencies> & {
    users?: import("../../domain/entity/User.js").User[];
    roles?: import("../../domain/entity/Role.js").Role[];
    tenants?: import("../../domain/entity/Tenant.js").Tenant[];
    organizations?: import("../../domain/entity/Organization.js").Organization[];
    criteria?: import("../../domain/entity/JudgmentCriterion.js").JudgmentCriterion[];
    cases?: import("../../domain/entity/JudgmentCase.js").JudgmentCase[];
    documents?: import("../../domain/entity/Document.js").Document[];
    consultations?: import("../../domain/entity/Consultation.js").Consultation[];
    attachments?: import("../../domain/entity/ConsultationAttachment.js").ConsultationAttachment[];
    files?: Map<string, Uint8Array>;
  } = {},
): AppDependencies => {
  const users = overrides.users ?? [];
  const roles = overrides.roles ?? [];
  const tenants = overrides.tenants ?? [];
  const sessions = new Map<
    string,
    { userId: string; tenantId: string | null; expiresAt: string }
  >();
  const organizations = overrides.organizations ?? [];
  const criteria = overrides.criteria ?? [];
  const cases = overrides.cases ?? [];
  const documents = overrides.documents ?? [];
  const consultations = overrides.consultations ?? [];
  const attachments = overrides.attachments ?? [];
  const files = overrides.files ?? new Map<string, Uint8Array>();
  const userRepository = new InMemoryUserRepository(users);
  const roleRepository = new InMemoryRoleRepository(roles);
  const tenantRepository = new InMemoryTenantRepository(tenants);
  const termsAgreementRepository = new InMemoryTermsAgreementRepository();
  const tenantSubscriptionRepository =
    new InMemoryTenantSubscriptionRepository();
  const records = {
    tenants,
    users,
    roles,
    organizations,
    documents,
    judgmentCases: cases,
    consultations,
    consultationAttachments: attachments,
  };
  const tenantData = new InMemoryTenantData(records);
  const passwordHasher = new InMemoryPasswordHasher();
  return {
    passwordHasher,
    userRepository,
    roleRepository,
    tenantRepository,
    sessionRepository: new InMemorySessionRepository(sessions),
    organizationRepository: new InMemoryOrganizationRepository(
      organizations,
      users,
      cases,
    ),
    judgmentCaseRepository: new InMemoryJudgmentCaseRepository(cases),
    judgmentCriterionRepository: new InMemoryJudgmentCriterionRepository(
      criteria,
      cases,
      organizations,
    ),
    documentRepository: new InMemoryDocumentRepository(documents),
    consultationRepository: new InMemoryConsultationRepository(
      consultations,
      users,
    ),
    consultationAttachmentRepository:
      new InMemoryConsultationAttachmentRepository(attachments),
    fileStorage: new InMemoryFileStorage(files),
    documentExtraction: null,
    consultationMatching: matcher,
    googleLogin: null,
    contactEmail: null,
    signupRequestRepository: new InMemorySignupRequestRepository([], {
      tenantRepository,
      roleRepository,
      userRepository,
      tenantSubscriptionRepository,
      termsAgreementRepository,
    }),
    termsAgreementRepository,
    tenantSubscriptionRepository,
    tenantUsageRepository: new InMemoryTenantUsageRepository(),
    passwordResetRequestRepository:
      new InMemoryPasswordResetRequestRepository(),
    userTotpFactorRepository: new InMemoryUserTotpFactorRepository(),
    loginChallengeRepository: new InMemoryLoginChallengeRepository(),
    tenantOidcConnectionRepository:
      new InMemoryTenantOidcConnectionRepository(),
    oidcLoginAttemptRepository: new InMemoryOidcLoginAttemptRepository(),
    auditLogEntryRepository: new InMemoryAuditLogEntryRepository([], records),
    errorNotificationRepository: new InMemoryErrorNotificationRepository(),
    stripeWebhookEventRepository: new InMemoryStripeWebhookEventRepository(),
    tenantData,
    clock: new InMemoryClock(new Date("2026-01-01T00:00:00.000Z")),
    tokenGenerator: new InMemoryTokenGenerator(),
    secretCipher: new InMemorySecretCipher(),
    mail: new InMemoryMailSender(),
    payment: null,
    oidc: null,
    legalDocuments: new InMemoryLegalDocuments(),
    paidSaas: {
      enabled: false,
      productName: defaultProductName,
      plans: [],
      appBaseUrl: "http://localhost",
      errorNotificationTo: null,
      contactEmail: null,
      tenantDataDeletionEnabled: false,
      legalVersions: {
        termsOfService: "test",
        privacyPolicy: "test",
        commercialTransactions: "test",
      },
    },
    ...overrides,
  };
};
