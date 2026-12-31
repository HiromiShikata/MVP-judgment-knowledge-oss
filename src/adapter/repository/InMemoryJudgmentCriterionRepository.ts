import type { JudgmentCase } from "../../domain/entity/JudgmentCase.js";
import type { JudgmentCriterion } from "../../domain/entity/JudgmentCriterion.js";
import type { Organization } from "../../domain/entity/Organization.js";
import type {
  JudgmentCriterionListInput,
  JudgmentCriterionRepository,
  JudgmentCriterionSummary,
} from "../../domain/usecase/adapter-interface/repository/JudgmentCriterionRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";

export class InMemoryJudgmentCriterionRepository
  implements JudgmentCriterionRepository
{
  async findJudgmentCriterionById(_tenantId: string, id: string) {
    const item = this.criteria.find((criterion) => criterion.id === id);
    return item ?? null;
  }
  constructor(
    private readonly criteria: JudgmentCriterion[],
    private readonly judgmentCases: JudgmentCase[],
    private readonly organizations: Organization[],
  ) {}
  async findJudgmentCriterionByName(
    tenantId: string,
    name: string,
  ): Promise<JudgmentCriterion | null> {
    return (
      this.criteria.find(
        (item) => item.tenantId === tenantId && item.name === name,
      ) ?? null
    );
  }
  async listJudgmentCriteria(
    input: JudgmentCriterionListInput,
  ): Promise<RepositoryPage<JudgmentCriterionSummary>> {
    const visibleCases = this.judgmentCases.filter(
      (item) =>
        item.tenantId === input.tenantId &&
        item.status === "extracted" &&
        (input.viewableOrganizationIds === null ||
          item.deciders.some(
            (decider) =>
              input.viewableOrganizationIds?.includes(
                decider.organizationId,
              ) === true,
          )),
    );
    const items = this.criteria
      .filter(
        (criterion) =>
          criterion.tenantId === input.tenantId &&
          (!input.query || criterion.name.includes(input.query)),
      )
      .map((criterion) => {
        const cases = visibleCases.filter((item) =>
          item.criteriaIds.includes(criterion.id),
        );
        const organizationIds = [
          ...new Set(
            cases.flatMap((item) =>
              item.deciders.map((decider) => decider.organizationId),
            ),
          ),
        ];
        return {
          ...criterion,
          judgmentCaseCount: cases.length,
          organizationNames: organizationIds.map(
            (id) =>
              this.organizations.find((organization) => organization.id === id)
                ?.name ?? "",
          ),
        };
      })
      .filter((criterion) => criterion.judgmentCaseCount > 0);
    return {
      items: items.slice(input.offset, input.offset + input.limit),
      total: items.length,
    };
  }
  async saveJudgmentCriterion(criterion: JudgmentCriterion): Promise<void> {
    if (
      this.criteria.some(
        (item) =>
          item.id === criterion.id ||
          (item.tenantId === criterion.tenantId &&
            item.name === criterion.name),
      )
    )
      throw new Error("Judgment criterion already exists");
    this.criteria.push(criterion);
  }
}
