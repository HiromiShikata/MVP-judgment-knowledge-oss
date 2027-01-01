import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
export const organizationUpdate = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
  name: string,
  ipAddress: string | null,
) => {
  const { auth, tenantId } = await requireTenantAccess(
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
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "organizationUpdated",
    targetType: "organization",
    targetId: organization.id,
    ipAddress: ipAddress,
  });
  return { ...organization, userCount: 0, judgmentCaseCount: 0 };
};
