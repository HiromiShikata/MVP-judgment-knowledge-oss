import { NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
export const tenantSettingsGet = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  if (!auth.session.tenantId) throw new NotFoundError();
  const tenant = await dependencies.tenantRepository.findTenantById(
    auth.session.tenantId,
  );
  if (!tenant) throw new NotFoundError();
  return {
    loginMethods: tenant.loginMethods,
    allowedEmailDomain: tenant.allowedEmailDomain,
    googleLoginAvailable: dependencies.googleLogin !== null,
    ...(dependencies.paidSaas.enabled
      ? { totpRequired: tenant.totpRequired }
      : {}),
  };
};
