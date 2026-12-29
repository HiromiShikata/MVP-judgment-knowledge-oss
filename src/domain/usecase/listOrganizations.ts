import type { OrganizationRepository } from "./adapter-interface/repository/OrganizationRepository.js";
export const listOrganizations = (
  repository: OrganizationRepository,
  input: Parameters<OrganizationRepository["listOrganizations"]>[0],
) => repository.listOrganizations(input);
