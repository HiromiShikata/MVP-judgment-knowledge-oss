import type { JudgmentCase } from "../../domain/entity/JudgmentCase.js";
import type {
  ConsultationRecord,
  JudgmentCaseRecord,
  NamedRecord,
} from "../../domain/judgmentCase/JudgmentCaseRepository.js";
import type {
  JudgmentCaseListInput,
  JudgmentCaseRepository,
} from "../../domain/usecase/adapter-interface/repository/JudgmentCaseRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";

const isLegacyCase = (
  value: JudgmentCase | JudgmentCaseRecord,
): value is JudgmentCaseRecord => "pdfPage" in value;
const isVisible = (judgmentCase: JudgmentCase, ids: string[] | null): boolean =>
  ids === null ||
  judgmentCase.deciders.some((decider) => ids.includes(decider.organizationId));
export class InMemoryJudgmentCaseRepository implements JudgmentCaseRepository {
  readonly savedConsultations: ConsultationRecord[] = [];
  private readonly judgmentCases: (JudgmentCase | JudgmentCaseRecord)[];
  private readonly organizations: NamedRecord[];
  private readonly judgmentCriteria: NamedRecord[];
  constructor(
    judgmentCases: (JudgmentCase | JudgmentCaseRecord)[] = [],
    organizations: readonly NamedRecord[] = [],
    judgmentCriteria: readonly NamedRecord[] = [],
  ) {
    this.judgmentCases = judgmentCases;
    this.organizations = [...organizations];
    this.judgmentCriteria = [...judgmentCriteria];
  }
  async findJudgmentCaseById(
    tenantId: string,
    id: string,
    viewableOrganizationIds?: string[] | null,
  ): Promise<JudgmentCase | JudgmentCaseRecord | null> {
    const item = this.judgmentCases.find((value) =>
      isLegacyCase(value)
        ? value.id === id
        : value.tenantId === tenantId &&
          value.id === id &&
          value.status === "extracted" &&
          isVisible(value, viewableOrganizationIds ?? null),
    );
    return item ?? null;
  }
  async listJudgmentCases(
    input: JudgmentCaseListInput,
  ): Promise<RepositoryPage<JudgmentCase>>;
  async listJudgmentCases(tenantId: string): Promise<JudgmentCaseRecord[]>;
  async listJudgmentCases(
    input: JudgmentCaseListInput | string,
  ): Promise<RepositoryPage<JudgmentCase> | JudgmentCaseRecord[]> {
    if (typeof input === "string")
      return this.judgmentCases.filter((value): value is JudgmentCaseRecord =>
        isLegacyCase(value),
      );
    const items = this.judgmentCases.filter(
      (value): value is JudgmentCase =>
        !isLegacyCase(value) &&
        value.tenantId === input.tenantId &&
        value.status === "extracted" &&
        isVisible(value, input.viewableOrganizationIds) &&
        (input.organizationId === null ||
          value.deciders.some(
            (decider) => decider.organizationId === input.organizationId,
          )) &&
        (input.criterionId === null ||
          value.criteriaIds.includes(input.criterionId)) &&
        (input.documentId === null || value.documentId === input.documentId) &&
        (!input.query ||
          `${value.situation}${value.decision}${value.reason}`.includes(
            input.query,
          )),
    );
    return {
      items: items.slice(input.offset, input.offset + input.limit),
      total: items.length,
    };
  }
  async saveJudgmentCase(judgmentCase: JudgmentCase): Promise<void> {
    this.judgmentCases.push(judgmentCase);
  }
  async updateJudgmentCase(judgmentCase: JudgmentCase): Promise<void> {
    const index = this.judgmentCases.findIndex(
      (value) => !isLegacyCase(value) && value.id === judgmentCase.id,
    );
    if (index < 0) throw new Error("Judgment case not found");
    this.judgmentCases[index] = judgmentCase;
  }
  async listJudgmentCasesByDocument(tenantId: string, documentId: string) {
    return this.judgmentCases.filter(
      (value): value is JudgmentCase =>
        !isLegacyCase(value) &&
        value.tenantId === tenantId &&
        value.documentId === documentId,
    );
  }
  async listOrganizations(_tenantId: string): Promise<NamedRecord[]> {
    return [...this.organizations];
  }
  async listJudgmentCriteria(_tenantId: string): Promise<NamedRecord[]> {
    return [...this.judgmentCriteria];
  }
  async saveConsultationAnswer(
    _tenantId: string,
    consultation: ConsultationRecord,
  ): Promise<void> {
    this.savedConsultations.push(consultation);
  }
}
