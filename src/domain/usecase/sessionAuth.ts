import { ForbiddenError, UnauthorizedError } from "../entity/DomainError.js";
import type { PermissionCode } from "../entity/Permission.js";
import type { Session } from "../entity/Session.js";
import type { User } from "../entity/User.js";
import { paidPermissionCodes } from "../subscription/paidPermissionCodes.js";
import type { AppDependencies } from "./adapter-interface/ports.js";

export type AuthenticatedUser = {
  user: User;
  session: Session;
  permissions: PermissionCode[];
};
export const hashSessionToken = async (token: string): Promise<string> => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
};
export const authenticate = async (
  dependencies: AppDependencies,
  token: string,
): Promise<AuthenticatedUser> => {
  if (!token) throw new UnauthorizedError();
  const session = await dependencies.sessionRepository.findSessionByTokenHash(
    await hashSessionToken(token),
  );
  if (!session || Date.parse(session.expiresAt) <= Date.now())
    throw new UnauthorizedError();
  const user =
    (await dependencies.userRepository.findUserById(
      session.tenantId,
      session.userId,
    )) ??
    (session.tenantId
      ? await dependencies.userRepository.findUserById(null, session.userId)
      : null);
  if (!user) throw new UnauthorizedError();
  const roles = await dependencies.roleRepository.listRoles(user.tenantId);
  const isSuperAdmin = roles.some(
    (role) => user.roleIds.includes(role.id) && role.kind === "superAdmin",
  );
  return {
    user,
    session,
    permissions: isSuperAdmin
      ? ["manageTenants"]
      : [
          ...new Set(
            roles
              .filter((role) => user.roleIds.includes(role.id))
              .flatMap((role) => role.permissions)
              .filter(
                (code) =>
                  dependencies.paidSaas.enabled ||
                  !paidPermissionCodes.includes(code),
              ),
          ),
        ],
  };
};
export const requirePermission = (
  auth: AuthenticatedUser,
  permission: PermissionCode,
): void => {
  if (
    !auth.permissions.includes(permission) &&
    !auth.permissions.includes("manageTenants")
  )
    throw new ForbiddenError();
};
