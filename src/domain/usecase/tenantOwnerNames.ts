import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";

export const tenantOwnerNames = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const users = await dependencies.userRepository.listUsers(
    tenantId,
    "",
    10000,
    0,
  );
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  const ownerRoleIds = new Set(
    roles.filter((role) => role.kind === "owner").map((role) => role.id),
  );
  return {
    items: users.items
      .filter((user) => user.roleIds.some((id) => ownerRoleIds.has(id)))
      .map((user) => user.name),
  };
};
