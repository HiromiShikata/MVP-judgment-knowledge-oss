import type { Consultation } from "../../domain/entity/Consultation.js";
import type { ConsultationAttachment } from "../../domain/entity/ConsultationAttachment.js";
import type { Document } from "../../domain/entity/Document.js";
import type { JudgmentCase } from "../../domain/entity/JudgmentCase.js";
import type { Organization } from "../../domain/entity/Organization.js";
import type { Role } from "../../domain/entity/Role.js";
import type { Tenant } from "../../domain/entity/Tenant.js";
import type { User } from "../../domain/entity/User.js";
import type {
  TenantDataExport,
  TenantDataPort,
} from "../../domain/usecase/adapter-interface/repository/TenantDataRepository.js";

export type InMemoryTenantRecords = {
  tenants: Tenant[];
  users: User[];
  roles: Role[];
  organizations: Organization[];
  documents: Document[];
  judgmentCases: JudgmentCase[];
  consultations: Consultation[];
  consultationAttachments: ConsultationAttachment[];
};

const removeWhere = <T>(items: T[], predicate: (item: T) => boolean): void => {
  for (let index = items.length - 1; index >= 0; index -= 1)
    if (predicate(items[index] as T)) items.splice(index, 1);
};

export class InMemoryTenantData implements TenantDataPort {
  constructor(
    private readonly records: InMemoryTenantRecords = {
      tenants: [],
      users: [],
      roles: [],
      organizations: [],
      documents: [],
      judgmentCases: [],
      consultations: [],
      consultationAttachments: [],
    },
  ) {}

  async exportAll(tenantId: string): Promise<TenantDataExport> {
    const {
      users,
      roles,
      organizations,
      documents,
      judgmentCases,
      consultations,
      consultationAttachments,
    } = this.records;
    return {
      user_account: users
        .filter((user) => user.tenantId === tenantId)
        .map((user) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          status: user.status,
          roleIds: user.roleIds,
          organizationIds: user.organizationIds,
          viewableOrganizationIds: user.viewableOrganizationIds,
        })),
      role: roles
        .filter((role) => role.tenantId === tenantId)
        .map((role) => ({
          id: role.id,
          name: role.name,
          kind: role.kind,
          permissions: role.permissions,
        })),
      organization: organizations
        .filter((organization) => organization.tenantId === tenantId)
        .map((organization) => ({
          id: organization.id,
          name: organization.name,
        })),
      document: documents
        .filter((document) => document.tenantId === tenantId)
        .map((document) => ({
          id: document.id,
          title: document.title,
          kind: document.kind,
          url: document.url,
          pageCount: document.pageCount,
          status: document.status,
        })),
      judgment_case: judgmentCases
        .filter((judgmentCase) => judgmentCase.tenantId === tenantId)
        .map((judgmentCase) => ({
          id: judgmentCase.id,
          documentId: judgmentCase.documentId,
          situation: judgmentCase.situation,
          decision: judgmentCase.decision,
          reason: judgmentCase.reason,
          quote: judgmentCase.quote,
          page: judgmentCase.page,
          status: judgmentCase.status,
        })),
      consultation: consultations
        .filter((consultation) => consultation.tenantId === tenantId)
        .map((consultation) => ({
          id: consultation.id,
          askerId: consultation.askerId,
          situation: consultation.situation,
          matches: consultation.matches,
          recordedJudgment: consultation.recordedJudgment,
          createdAt: consultation.createdAt,
        })),
      consultation_attachment: consultationAttachments
        .filter((attachment) => attachment.tenantId === tenantId)
        .map((attachment) => ({
          id: attachment.id,
          tenantId: attachment.tenantId,
          consultationId: attachment.consultationId,
          judgmentCaseId: attachment.judgmentCaseId,
          kind: attachment.kind,
          fileName: attachment.fileName,
          mediaType: attachment.mediaType,
          byteSize: attachment.byteSize,
          createdAt: attachment.createdAt,
        })),
    };
  }

  async deleteAll(tenantId: string): Promise<void> {
    const records = this.records;
    removeWhere(records.users, (user) => user.tenantId === tenantId);
    removeWhere(records.roles, (role) => role.tenantId === tenantId);
    removeWhere(records.organizations, (item) => item.tenantId === tenantId);
    removeWhere(records.documents, (item) => item.tenantId === tenantId);
    removeWhere(records.judgmentCases, (item) => item.tenantId === tenantId);
    removeWhere(records.consultations, (item) => item.tenantId === tenantId);
    removeWhere(
      records.consultationAttachments,
      (item) => item.tenantId === tenantId,
    );
  }
}
