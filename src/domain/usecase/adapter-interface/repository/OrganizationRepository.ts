import type { Organization } from "../../../entity/Organization.js";
import type { RepositoryPage } from "./RepositoryTypes.js";

export type OrganizationListInput = {
  tenantId: string;
  viewableOrganizationIds: string[] | null;
  query: string;
  limit: number;
  offset: number;
};

export interface OrganizationRepository {
  findOrganizationById(
    tenantId: string,
    id: string,
  ): Promise<Organization | null>;
  findOrganizationByName(
    tenantId: string,
    name: string,
  ): Promise<Organization | null>;
  listOrganizations(
    input: OrganizationListInput,
  ): Promise<RepositoryPage<Organization>>;
  countOrganizationUsers(organizationId: string): Promise<number>;
  countOrganizationJudgmentCases(organizationId: string): Promise<number>;
  saveOrganization(organization: Organization): Promise<void>;
  updateOrganization(organization: Organization): Promise<void>;
}
