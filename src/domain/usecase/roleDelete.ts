import { ConflictError, NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { assertOwnerRoleAccess } from "./roleAssignmentCheck.js";
export const roleDelete = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
  ipAddress: string | null,
) => {
  const { auth, tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const role = await dependencies.roleRepository.findRoleById(tenantId, id);
  if (!role) throw new NotFoundError();
  assertOwnerRoleAccess({
    enabled: dependencies.paidSaas.enabled,
    actor: auth,
    allRoles: await dependencies.roleRepository.listRoles(tenantId),
    roles: [role],
  });
  const users = await dependencies.userRepository.listUsers(
    tenantId,
    "",
    1000000,
    0,
  );
  if (
    role.kind !== "custom" ||
    users.items.some((user) => user.roleIds.includes(id))
  )
    throw new ConflictError();
  await dependencies.roleRepository.deleteRole(tenantId, id);
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "roleDeleted",
    targetType: "role",
    targetId: role.id,
    ipAddress,
  });
};
