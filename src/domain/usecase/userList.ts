import type { AppDependencies } from "./adapter-interface/ports.js";
import { requireTenantAccess } from "./administrationSupport.js";
export const userList = async (
  dependencies: AppDependencies,
  token: string,
  query: string,
  limit: number,
  offset: number,
) => {
  const { tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const page = await dependencies.userRepository.listUsers(
    tenantId,
    query,
    limit,
    offset,
  );
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  const organizations =
    await dependencies.organizationRepository.listOrganizations({
      tenantId,
      viewableOrganizationIds: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
  return {
    items: page.items.map((user) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      roles: roles
        .filter((role) => user.roleIds.includes(role.id))
        .map((role) => ({ id: role.id, name: role.name })),
      organizations: organizations.items
        .filter((organization) =>
          user.organizationIds.includes(organization.id),
        )
        .map((organization) => ({
          id: organization.id,
          name: organization.name,
        })),
      viewableOrganizations: organizations.items
        .filter((organization) =>
          user.viewableOrganizationIds.includes(organization.id),
        )
        .map((organization) => ({
          id: organization.id,
          name: organization.name,
        })),
    })),
    total: page.total,
  };
};
