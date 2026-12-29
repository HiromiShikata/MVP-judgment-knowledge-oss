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
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { assertRoleAssignment } from "./roleAssignmentCheck.js";
import { tenantContractLimitFind } from "./usage/tenantContractLimitFind.js";
import { UsageLimitError } from "./usage/UsageLimitError.js";
export type UserCreateInput = {
  email: string;
  name: string;
  password: string | null;
  roleIds: string[];
  organizationIds: string[];
  viewableOrganizationIds: string[];
  ipAddress: string | null;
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
  assertRoleAssignment({
    enabled: dependencies.paidSaas.enabled,
    actor: auth,
    allRoles: roles,
    roles: selectedRoles,
  });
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
  const contract = await tenantContractLimitFind(dependencies, tenantId);
  if (contract === null) await dependencies.userRepository.saveUser(user);
  else if (
    !(await dependencies.userRepository.saveUserWithinLimit(
      user,
      contract.plan.userLimit,
    ))
  )
    throw new UsageLimitError(
      "user",
      contract.plan.userLimit,
      contract.periodEnd,
    );
  await auditLogRecord(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "userCreated",
    targetType: "user",
    targetId: user.id,
    ipAddress: input.ipAddress,
  });
  return userView(dependencies, user, roles);
};
