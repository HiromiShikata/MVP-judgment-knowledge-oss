import { ForbiddenError } from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { Role } from "../entity/Role.js";
import type { User } from "../entity/User.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";

export const requireTenantAccess = async (
  dependencies: AppDependencies,
  token: string,
  permission: PermissionCode,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, permission);
  if (!auth.session.tenantId) throw new ForbiddenError();
  return { auth, tenantId: auth.session.tenantId };
};

export const canAssignRoles = (
  actor: User,
  allRoles: Role[],
  selectedRoles: Role[],
  permissions: PermissionCode[],
): boolean => {
  const holdsEveryPermission = permissions.includes("manageTenants");
  return selectedRoles.every(
    (role) =>
      role.kind !== "superAdmin" &&
      (role.kind !== "owner" ||
        holdsEveryPermission ||
        allRoles.some(
          (candidate) =>
            candidate.kind === "owner" && actor.roleIds.includes(candidate.id),
        )) &&
      (holdsEveryPermission ||
        role.permissions.every((permission) =>
          permissions.includes(permission),
        )),
  );
};

export const userView = async (
  dependencies: AppDependencies,
  user: User,
  roles: Role[],
): Promise<{
  id: string;
  name: string;
  email: string;
  status: User["status"];
  roles: { id: string; name: string }[];
  organizations: { id: string; name: string }[];
  viewableOrganizations: { id: string; name: string }[];
}> => {
  const organizations =
    await dependencies.organizationRepository.listOrganizations({
      tenantId: user.tenantId ?? "",
      viewableOrganizationIds: null,
      query: "",
      limit: 10000,
      offset: 0,
    });
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    status: user.status,
    roles: roles
      .filter((role) => user.roleIds.includes(role.id))
      .map((role) => ({ id: role.id, name: role.name })),
    organizations: organizations.items
      .filter((organization) => user.organizationIds.includes(organization.id))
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
  };
};
