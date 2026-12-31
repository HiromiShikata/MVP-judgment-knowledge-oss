import type { JudgmentCase } from "../../domain/entity/JudgmentCase.js";
import type { Organization } from "../../domain/entity/Organization.js";
import type { User } from "../../domain/entity/User.js";
import type {
  OrganizationListInput,
  OrganizationRepository,
} from "../../domain/usecase/adapter-interface/repository/OrganizationRepository.js";
import type { RepositoryPage } from "../../domain/usecase/adapter-interface/repository/RepositoryTypes.js";

export class InMemoryOrganizationRepository implements OrganizationRepository {
  constructor(
    private readonly organizations: Organization[],
    private readonly users: User[],
    private readonly judgmentCases: JudgmentCase[],
  ) {}
  async findOrganizationById(
    tenantId: string,
    id: string,
  ): Promise<Organization | null> {
    return (
      this.organizations.find(
        (item) => item.tenantId === tenantId && item.id === id,
      ) ?? null
    );
  }
  async findOrganizationByName(
    tenantId: string,
    name: string,
  ): Promise<Organization | null> {
    return (
      this.organizations.find(
        (item) => item.tenantId === tenantId && item.name === name,
      ) ?? null
    );
  }
  async listOrganizations(
    input: OrganizationListInput,
  ): Promise<RepositoryPage<Organization>> {
    const items = this.organizations.filter(
      (item) =>
        item.tenantId === input.tenantId &&
        (input.viewableOrganizationIds === null ||
          input.viewableOrganizationIds.includes(item.id)) &&
        (!input.query || item.name.includes(input.query)),
    );
    return {
      items: items.slice(input.offset, input.offset + input.limit),
      total: items.length,
    };
  }
  async countOrganizationUsers(organizationId: string): Promise<number> {
    return this.users.filter((item) =>
      item.organizationIds.includes(organizationId),
    ).length;
  }
  async countOrganizationJudgmentCases(
    organizationId: string,
  ): Promise<number> {
    return this.judgmentCases.filter(
      (item) =>
        item.status === "extracted" &&
        item.deciders.some(
          (decider) => decider.organizationId === organizationId,
        ),
    ).length;
  }
  async saveOrganization(organization: Organization): Promise<void> {
    if (
      this.organizations.some(
        (item) =>
          item.id === organization.id ||
          (item.tenantId === organization.tenantId &&
            item.name === organization.name),
      )
    )
      throw new Error("Organization already exists");
    this.organizations.push(organization);
  }
  async updateOrganization(organization: Organization): Promise<void> {
    const index = this.organizations.findIndex(
      (item) =>
        item.id === organization.id && item.tenantId === organization.tenantId,
    );
    if (index < 0) throw new Error("Organization not found");
    this.organizations[index] = organization;
  }
}
