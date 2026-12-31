import { ForbiddenError } from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { Role } from "../entity/Role.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export type RoleCreateInput = { name: string; permissions: PermissionCode[] };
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
  const role: Role = {
    id: `role-${crypto.randomUUID()}`,
    name: input.name,
    kind: "custom",
    permissions: input.permissions,
    tenantId,
  };
  await dependencies.roleRepository.saveRole(role);
  return { ...role, userCount: 0 };
};
