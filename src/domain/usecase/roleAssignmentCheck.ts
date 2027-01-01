import { ForbiddenError } from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { Role } from "../entity/Role.js";
import type { AuthenticatedUser } from "./sessionAuth.js";

const isOwner = (actor: AuthenticatedUser, allRoles: Role[]): boolean =>
  allRoles.some(
    (role) => role.kind === "owner" && actor.user.roleIds.includes(role.id),
  );

export const assertOwnerRoleAccess = (input: {
  enabled: boolean;
  actor: AuthenticatedUser;
  allRoles: Role[];
  roles: Role[];
}): void => {
  if (!input.enabled) return;
  if (
    input.roles.some((role) => role.kind === "owner") &&
    !isOwner(input.actor, input.allRoles)
  )
    throw new ForbiddenError();
};

const holdsEveryPermission = (actor: AuthenticatedUser): boolean =>
  actor.permissions.includes("manageTenants");

export const assertPermissionsHeld = (input: {
  enabled: boolean;
  actor: AuthenticatedUser;
  permissions: PermissionCode[];
}): void => {
  if (!input.enabled || holdsEveryPermission(input.actor)) return;
  if (
    input.permissions.some(
      (permission) => !input.actor.permissions.includes(permission),
    )
  )
    throw new ForbiddenError();
};

export const assertRoleAssignment = (input: {
  enabled: boolean;
  actor: AuthenticatedUser;
  allRoles: Role[];
  roles: Role[];
}): void => {
  if (!input.enabled || holdsEveryPermission(input.actor)) return;
  assertOwnerRoleAccess(input);
  assertPermissionsHeld({
    enabled: input.enabled,
    actor: input.actor,
    permissions: input.roles.flatMap((role) => role.permissions),
  });
};
