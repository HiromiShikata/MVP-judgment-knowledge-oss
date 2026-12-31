import { BadRequestError, NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies, Tenant } from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
export const tenantSettingsUpdate = async (
  dependencies: AppDependencies,
  token: string,
  input: Pick<Tenant, "loginMethods" | "allowedEmailDomain">,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  if (input.loginMethods.length < 1) throw new BadRequestError();
  if (!auth.session.tenantId) throw new NotFoundError();
  const tenant = await dependencies.tenantRepository.findTenantById(
    auth.session.tenantId,
  );
  if (!tenant) throw new NotFoundError();
  tenant.loginMethods = input.loginMethods;
  tenant.allowedEmailDomain = input.allowedEmailDomain;
  await dependencies.tenantRepository.updateTenant(tenant);
  return {
    loginMethods: tenant.loginMethods,
    allowedEmailDomain: tenant.allowedEmailDomain,
  };
};
