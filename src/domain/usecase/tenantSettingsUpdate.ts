import {
  BadRequestError,
  NotFoundError,
  PasswordLoginRequiredError,
} from "../entity/DomainError.js";
import type { AppDependencies, Tenant } from "./adapter-interface/ports.js";
import { auditLogRecord } from "./audit/auditLogRecord.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
export const tenantSettingsUpdate = async (
  dependencies: AppDependencies,
  token: string,
  input: Pick<Tenant, "loginMethods" | "allowedEmailDomain"> & {
    totpRequired: boolean | null;
    ipAddress: string | null;
  },
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  if (input.loginMethods.length < 1) throw new BadRequestError();
  if (!dependencies.googleLogin && !input.loginMethods.includes("password"))
    throw new PasswordLoginRequiredError();
  if (!auth.session.tenantId) throw new NotFoundError();
  const tenant = await dependencies.tenantRepository.findTenantById(
    auth.session.tenantId,
  );
  if (!tenant) throw new NotFoundError();
  tenant.loginMethods = input.loginMethods;
  tenant.allowedEmailDomain = input.allowedEmailDomain;
  if (input.totpRequired !== null && dependencies.paidSaas.enabled)
    tenant.totpRequired = input.totpRequired;
  await dependencies.tenantRepository.updateTenant(tenant);
  await auditLogRecord(dependencies, {
    tenantId: tenant.id,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    action: "tenantSettingsUpdated",
    targetType: "tenant",
    targetId: tenant.id,
    ipAddress: input.ipAddress,
  });
  return {
    loginMethods: tenant.loginMethods,
    allowedEmailDomain: tenant.allowedEmailDomain,
    ...(dependencies.paidSaas.enabled
      ? { totpRequired: tenant.totpRequired }
      : {}),
  };
};
