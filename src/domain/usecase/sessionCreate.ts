import { UnauthorizedError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, hashSessionToken } from "./sessionAuth.js";

export const sessionCreate = async (
  dependencies: AppDependencies,
  input: { email: string; password: string },
): Promise<{
  token: string;
  user: Awaited<ReturnType<typeof sessionView>>;
}> => {
  const user = await dependencies.userRepository.findUserByEmail(input.email);
  if (
    !user ||
    !(await dependencies.passwordHasher.verify(
      input.password,
      user.passwordHash,
    ))
  )
    throw new UnauthorizedError();
  const roles = await dependencies.roleRepository.listRoles(user.tenantId);
  const isSuperAdmin = roles.some(
    (role) => user.roleIds.includes(role.id) && role.kind === "superAdmin",
  );
  const tenantId = isSuperAdmin
    ? (user.tenantId ??
      (await dependencies.tenantRepository.listTenants())[0]?.id ??
      null)
    : user.tenantId;
  const tenant = tenantId
    ? await dependencies.tenantRepository.findTenantById(tenantId)
    : null;
  if (
    !isSuperAdmin &&
    (!tenant?.loginMethods.includes("password") ||
      (tenant.allowedEmailDomain !== null &&
        !user.email.endsWith(`@${tenant.allowedEmailDomain}`)))
  )
    throw new UnauthorizedError();
  user.status = "active";
  await dependencies.userRepository.updateUser(user);
  const token = crypto.randomUUID();
  await dependencies.sessionRepository.saveSession({
    tokenHash: await hashSessionToken(token),
    userId: user.id,
    tenantId,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });
  const auth = await authenticate(dependencies, token);
  return { token, user: await sessionView(dependencies, auth, tenantId) };
};
export const sessionView = async (
  dependencies: AppDependencies,
  auth: {
    user: import("../entity/User.js").User;
    permissions: import("../entity/Permission.js").PermissionCode[];
  },
  tenantId: string | null,
) => {
  const tenant = tenantId
    ? await dependencies.tenantRepository.findTenantById(tenantId)
    : null;
  const tenants = auth.permissions.includes("manageTenants")
    ? await dependencies.tenantRepository.listTenants()
    : [];
  return {
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      organizationIds: auth.user.organizationIds,
    },
    tenant: tenant ? { id: tenant.id, name: tenant.name } : null,
    isSuperAdmin: auth.permissions.includes("manageTenants"),
    permissions: auth.permissions,
    tenants: tenants.map((item) => ({ id: item.id, name: item.name })),
  };
};
