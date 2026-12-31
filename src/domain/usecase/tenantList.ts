import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
export const tenantList = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenants");
  const tenants = await dependencies.tenantRepository.listTenants();
  const items = await Promise.all(
    tenants.map(async (tenant) => {
      const users = await dependencies.userRepository.listUsers(
        tenant.id,
        "",
        10000,
        0,
      );
      const roles = await dependencies.roleRepository.listRoles(tenant.id);
      const ownerRoleIds = roles
        .filter((role) => role.kind === "owner")
        .map((role) => role.id);
      return {
        id: tenant.id,
        name: tenant.name,
        userCount: users.total,
        ownerEmails: users.items
          .filter((user) =>
            user.roleIds.some((id) => ownerRoleIds.includes(id)),
          )
          .map((user) => user.email),
        ownerNames: users.items
          .filter((user) =>
            user.roleIds.some((id) => ownerRoleIds.includes(id)),
          )
          .map((user) => user.name),
      };
    }),
  );
  return { items, total: tenants.length };
};
