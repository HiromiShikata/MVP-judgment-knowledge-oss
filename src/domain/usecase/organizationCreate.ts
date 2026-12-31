import { BadRequestError, ConflictError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const organizationCreate = async (
  dependencies: AppDependencies,
  token: string,
  name: string,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageOrganizations",
  );
  if (!name) throw new BadRequestError();
  if (
    await dependencies.organizationRepository.findOrganizationByName(
      tenantId,
      name,
    )
  )
    throw new ConflictError();
  const organization = { id: `org-${crypto.randomUUID()}`, tenantId, name };
  await dependencies.organizationRepository.saveOrganization(organization);
  return { ...organization, userCount: 0, judgmentCaseCount: 0 };
};
