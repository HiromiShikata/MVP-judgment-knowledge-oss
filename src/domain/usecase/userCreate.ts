import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from "../entity/DomainError.js";
import type { AppDependencies, User } from "./adapter-interface/ports.js";
import {
  canAssignRoles,
  requireTenantAccess,
  userView,
} from "./administrationSupport.js";
export type UserCreateInput = {
  email: string;
  name: string;
  password: string | null;
  roleIds: string[];
  organizationIds: string[];
  viewableOrganizationIds: string[];
};
export const userCreate = async (
  dependencies: AppDependencies,
  token: string,
  input: UserCreateInput,
) => {
  const { auth, tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  if (await dependencies.userRepository.findUserByEmail(input.email))
    throw new ConflictError();
  if (input.password !== null && input.password.length < 12)
    throw new BadRequestError();
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  const selectedRoles = roles.filter((role) => input.roleIds.includes(role.id));
  if (
    selectedRoles.length !== input.roleIds.length ||
    !canAssignRoles(auth.user, roles, selectedRoles, auth.permissions)
  )
    throw new ForbiddenError();
  const user: User = {
    id: `user-${crypto.randomUUID()}`,
    email: input.email,
    name: input.name,
    passwordHash:
      input.password === null
        ? ""
        : await dependencies.passwordHasher.hash(input.password),
    status: "invited",
    tenantId,
    roleIds: input.roleIds,
    organizationIds: input.organizationIds,
    viewableOrganizationIds: input.viewableOrganizationIds,
  };
  await dependencies.userRepository.saveUser(user);
  return userView(dependencies, user, roles);
};
