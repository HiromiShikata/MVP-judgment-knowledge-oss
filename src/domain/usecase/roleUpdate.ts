import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export type RoleUpdateInput = { name: string; permissions: PermissionCode[] };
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
  if (role.kind !== "custom") throw new ConflictError();
  if (
    input.permissions.some(
      (permission) =>
        !auth.permissions.includes(permission) &&
        !auth.permissions.includes("manageTenants"),
    )
  )
    throw new ForbiddenError();
  role.name = input.name;
  role.permissions = input.permissions;
  await dependencies.roleRepository.updateRole(role);
  return role;
};
