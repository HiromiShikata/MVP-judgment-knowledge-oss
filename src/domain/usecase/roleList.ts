import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const roleList = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  const users = await dependencies.userRepository.listUsers(
    tenantId,
    "",
    1000000,
    0,
  );
  return {
    items: roles.map((role) => ({
      ...role,
      userCount: users.items.filter((user) => user.roleIds.includes(role.id))
        .length,
    })),
    total: roles.length,
  };
};
