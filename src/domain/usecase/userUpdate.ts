import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import {
  canAssignRoles,
  requireTenantAccess,
  userView,
} from "./administrationSupport.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { assertRoleAssignment } from "./roleAssignmentCheck.js";
export type UserUpdateInput = {
  name: string;
  password: string | null;
  roleIds: string[];
  organizationIds: string[];
  viewableOrganizationIds: string[];
  ipAddress: string | null;
};
export const userUpdate = async (
  dependencies: AppDependencies,
  token: string,
  id: string,
  input: UserUpdateInput,
) => {
  const { auth, tenantId } = await requireTenantAccess(
    dependencies,
    token,
    "manageUsers",
  );
  const user = await dependencies.userRepository.findUserById(tenantId, id);
  if (!user) throw new NotFoundError();
  const roles = await dependencies.roleRepository.listRoles(tenantId);
  const selectedRoles = roles.filter((role) => input.roleIds.includes(role.id));
  if (
    selectedRoles.length !== input.roleIds.length ||
    !canAssignRoles(auth.user, roles, selectedRoles, auth.permissions)
  )
    throw new ForbiddenError();
  assertRoleAssignment({
    enabled: dependencies.paidSaas.enabled,
    actor: auth,
    allRoles: roles,
    roles: selectedRoles,
  });
  if (input.password !== null) {
    if (input.password.length < 12) throw new BadRequestError();
    user.passwordHash = await dependencies.passwordHasher.hash(input.password);
  }
  user.name = input.name;
  user.roleIds = input.roleIds;
  user.organizationIds = input.organizationIds;
  user.viewableOrganizationIds = input.viewableOrganizationIds;
  await dependencies.userRepository.updateUser(user);
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "userUpdated",
    targetType: "user",
    targetId: user.id,
    ipAddress: input.ipAddress,
  });
  return userView(dependencies, user, roles);
};
