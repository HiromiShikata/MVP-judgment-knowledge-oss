import { ConflictError, NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const roleDelete = async (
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
  if (
    role.kind !== "custom" ||
    users.items.some((user) => user.roleIds.includes(id))
  )
    throw new ConflictError();
  await dependencies.roleRepository.deleteRole(tenantId, id);
};
