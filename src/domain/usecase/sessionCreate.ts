import { UnauthorizedError } from "../entity/DomainError.js";
import type { User } from "../entity/User.js";
import {
  requireSecondFactor,
  type SecondFactorRequirement,
} from "./accountSecurity/loginChallenge.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { authenticate, hashSessionToken } from "./sessionAuth.js";

export const sessionCreate = async (
  dependencies: AppDependencies,
  input: { email: string; password: string; ipAddress: string | null },
): Promise<
  | {
      kind: "session";
      token: string;
      user: Awaited<ReturnType<typeof sessionView>>;
    }
  | Extract<SecondFactorRequirement, { kind: "challenge" }>
> => {
  const user = await dependencies.userRepository.findUserByEmail(input.email);
  if (!user) throw new UnauthorizedError();
  if (
    !(await dependencies.passwordHasher.verify(
      input.password,
      user.passwordHash,
    ))
  ) {
    if (user.tenantId !== null)
      await auditLogRecord(dependencies, {
        tenantId: user.tenantId,
        actorUserId: user.id,
        actorEmail: user.email,
        action: "loginFailed",
        targetType: "user",
        targetId: user.id,
        ipAddress: input.ipAddress,
      });
    throw new UnauthorizedError();
  }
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
  const secondFactor = await requireSecondFactor(dependencies, {
    user,
    tenant,
    tenantId,
  });
  if (secondFactor.kind === "challenge") return secondFactor;
  const issued = await issueSession(dependencies, user, tenantId);
  if (tenantId !== null)
    await auditLogRecord(dependencies, {
      tenantId,
      actorUserId: user.id,
      actorEmail: user.email,
      action: "login",
      targetType: "user",
      targetId: user.id,
      ipAddress: input.ipAddress,
    });
  return { kind: "session", ...issued };
};

export const issueSession = async (
  dependencies: AppDependencies,
  user: User,
  tenantId: string | null,
): Promise<{
  token: string;
  user: Awaited<ReturnType<typeof sessionView>>;
}> => {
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
  const totpFactor =
    await dependencies.userTotpFactorRepository.findUserTotpFactor(
      auth.user.id,
    );
  const subscription =
    tenantId && dependencies.paidSaas.enabled
      ? await dependencies.tenantSubscriptionRepository.findTenantSubscription(
          tenantId,
        )
      : null;
  return {
    user: {
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      organizationIds: auth.user.organizationIds,
    },
    tenant: tenant ? { id: tenant.id, name: tenant.name } : null,
    isSuperAdmin: auth.permissions.includes("manageTenants"),
    ...(dependencies.paidSaas.enabled
      ? {
          paidSaasEnabled: true,
          subscriptionStatus: subscription?.status ?? null,
        }
      : {}),
    totpEnabled: totpFactor !== null && totpFactor.confirmedAt !== null,
    permissions: auth.permissions,
    tenants: tenants.map((item) => ({ id: item.id, name: item.name })),
  };
};
