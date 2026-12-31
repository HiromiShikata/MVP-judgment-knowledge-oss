export type RepositoryPage<T> = { items: T[]; total: number };

export type OrganizationRepository<Organization> = {
  findOrganizationById(
    tenantId: string,
    id: string,
  ): Promise<Organization | null>;
  findOrganizationByName(
    tenantId: string,
    name: string,
  ): Promise<Organization | null>;
  listOrganizations(
    tenantId: string,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<Organization>>;
  saveOrganization(organization: Organization): Promise<void>;
  updateOrganization(organization: Organization): Promise<void>;
};

export type JudgmentCaseRepository<JudgmentCase> = {
  findJudgmentCaseById(
    tenantId: string,
    id: string,
  ): Promise<JudgmentCase | null>;
  listJudgmentCases(input: {
    tenantId: string;
    organizationId: string | null;
    criterionId: string | null;
    documentId: string | null;
    query: string;
    limit: number;
    offset: number;
  }): Promise<RepositoryPage<JudgmentCase>>;
  saveJudgmentCase(judgmentCase: JudgmentCase): Promise<void>;
  updateJudgmentCase(judgmentCase: JudgmentCase): Promise<void>;
};

export type JudgmentCriterionRepository<JudgmentCriterion> = {
  listJudgmentCriteria(
    tenantId: string,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<JudgmentCriterion>>;
  findJudgmentCriterionByName(
    tenantId: string,
    name: string,
  ): Promise<JudgmentCriterion | null>;
  saveJudgmentCriterion(criterion: JudgmentCriterion): Promise<void>;
};

export type DocumentRepository<Document> = {
  findDocumentById(tenantId: string, id: string): Promise<Document | null>;
  listDocuments(
    tenantId: string,
    status: string | null,
    query: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<Document>>;
  saveDocument(document: Document): Promise<void>;
  updateDocument(document: Document): Promise<void>;
};

export type ConsultationRepository<Consultation> = {
  findConsultationById(
    tenantId: string,
    id: string,
  ): Promise<Consultation | null>;
  listConsultations(
    tenantId: string,
    limit: number,
    offset: number,
  ): Promise<RepositoryPage<Consultation>>;
  saveConsultation(consultation: Consultation): Promise<void>;
  updateConsultation(consultation: Consultation): Promise<void>;
};

export type FileStorage = {
  getFile(key: string): Promise<Uint8Array | null>;
  putFile(key: string, value: Uint8Array): Promise<void>;
};
