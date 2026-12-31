import { NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const roleGet = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const role = await dependencies.roleRepository.findRoleById(tenantId, id);
  if (!role) throw new NotFoundError();
  const users = await dependencies.userRepository.listUsers(
    tenantId,
    "",
    1000000,
    0,
  );
  return {
    ...role,
    userCount: users.items.filter((user) => user.roleIds.includes(role.id))
      .length,
  };
};
