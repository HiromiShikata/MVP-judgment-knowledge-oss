import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const organizationUpdate = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
  name: string,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageOrganizations",
  );
  if (!name) throw new BadRequestError();
  const organization =
    await dependencies.organizationRepository.findOrganizationById(
      tenantId,
      id,
    );
  if (!organization) throw new NotFoundError();
  const duplicate =
    await dependencies.organizationRepository.findOrganizationByName(
      tenantId,
      name,
    );
  if (duplicate && duplicate.id !== organization.id) throw new ConflictError();
  organization.name = name;
  await dependencies.organizationRepository.updateOrganization(organization);
  return { ...organization, userCount: 0, judgmentCaseCount: 0 };
};
