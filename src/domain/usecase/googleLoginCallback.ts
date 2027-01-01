import { UnauthorizedError } from "../entity/DomainError.js";
import { requireSecondFactor } from "./accountSecurity/loginChallenge.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { hashSessionToken } from "./sessionAuth.js";
export const googleLoginCallback = async (
  dependencies: AppDependencies,
  input: { code: string; redirectUri: string },
) => {
  if (!dependencies.googleLogin) throw new UnauthorizedError();
  const info = await dependencies.googleLogin.exchangeAuthorizationCode(input);
  const user = await dependencies.userRepository.findUserByEmail(info.email);
  if (!user || !info.emailVerified) throw new UnauthorizedError();
  const roles = await dependencies.roleRepository.listRoles(user.tenantId);
  const superAdmin = roles.some(
    (role) => user.roleIds.includes(role.id) && role.kind === "superAdmin",
  );
  const tenant = user.tenantId
    ? await dependencies.tenantRepository.findTenantById(user.tenantId)
    : superAdmin
      ? ((await dependencies.tenantRepository.listTenants())[0] ?? null)
      : null;
  if (!tenant?.loginMethods.includes("google")) throw new UnauthorizedError();
  const secondFactor = await requireSecondFactor(dependencies, {
    user,
    tenant,
    tenantId: tenant.id,
  });
  if (secondFactor.kind === "challenge") return secondFactor;
  const token = crypto.randomUUID();
  await dependencies.sessionRepository.saveSession({
    tokenHash: await hashSessionToken(token),
    userId: user.id,
    tenantId: tenant.id,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  });
  return { kind: "session" as const, token };
};
