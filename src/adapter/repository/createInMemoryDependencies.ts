import type {
  AppDependencies,
  ConsultationMatchingPort,
} from "../../domain/usecase/adapter-interface/ports.js";
import { InMemoryPasswordHasher } from "../security/InMemoryPasswordHasher.js";
import { InMemoryConsultationAttachmentRepository } from "./InMemoryConsultationAttachmentRepository.js";
import { InMemoryConsultationRepository } from "./InMemoryConsultationRepository.js";
import { InMemoryDocumentRepository } from "./InMemoryDocumentRepository.js";
import { InMemoryFileStorage } from "./InMemoryFileStorage.js";
import { InMemoryJudgmentCaseRepository } from "./InMemoryJudgmentCaseRepository.js";
import { InMemoryJudgmentCriterionRepository } from "./InMemoryJudgmentCriterionRepository.js";
import { InMemoryOrganizationRepository } from "./InMemoryOrganizationRepository.js";
import { InMemoryRoleRepository } from "./InMemoryRoleRepository.js";
import { InMemorySessionRepository } from "./InMemorySessionRepository.js";
import { InMemoryTenantRepository } from "./InMemoryTenantRepository.js";
import { InMemoryUserRepository } from "./InMemoryUserRepository.js";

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
  const passwordHasher = new InMemoryPasswordHasher();
  return {
    passwordHasher,
    userRepository,
    roleRepository: new InMemoryRoleRepository(roles),
    tenantRepository: new InMemoryTenantRepository(tenants),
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
    ...overrides,
  };
};
