import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import {
  assertOwnerRoleAccess,
  assertPermissionsHeld,
} from "./roleAssignmentCheck.js";
export type RoleUpdateInput = {
  name: string;
  permissions: PermissionCode[];
  ipAddress: string | null;
};
export const roleUpdate = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
  input: RoleUpdateInput,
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
  if (role.kind !== "custom") throw new ConflictError();
  if (
    input.permissions.some(
      (permission) =>
        !auth.permissions.includes(permission) &&
        !auth.permissions.includes("manageTenants"),
    )
  )
    throw new ForbiddenError();
  assertPermissionsHeld({
    enabled: dependencies.paidSaas.enabled,
    actor: auth,
    permissions: input.permissions,
  });
  role.name = input.name;
  role.permissions = input.permissions;
  await dependencies.roleRepository.updateRole(role);
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "roleUpdated",
    targetType: "role",
    targetId: role.id,
    ipAddress: input.ipAddress,
  });
  return role;
};
