import { ForbiddenError } from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { Role } from "../entity/Role.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { assertPermissionsHeld } from "./roleAssignmentCheck.js";
export type RoleCreateInput = {
  name: string;
  permissions: PermissionCode[];
  ipAddress: string | null;
};
export const roleCreate = async (
  dependencies: AppDependencies,
  token: string,
  input: RoleCreateInput,
) => {
  const { auth, tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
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
  const role: Role = {
    id: `role-${crypto.randomUUID()}`,
    name: input.name,
    kind: "custom",
    permissions: input.permissions,
    tenantId,
  };
  await dependencies.roleRepository.saveRole(role);
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "roleCreated",
    targetType: "role",
    targetId: role.id,
    ipAddress: input.ipAddress,
  });
  return { ...role, userCount: 0 };
};
