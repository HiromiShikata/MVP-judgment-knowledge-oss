import { NotFoundError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditOidcConnectionChange } from "../audit/auditOidcConnectionChange.js";
import { authenticate, requirePermission } from "../sessionAuth.js";

export const ssoConnectionDelete = async (
  dependencies: AppDependencies,
  token: string,
  input: { ipAddress: string | null },
): Promise<void> => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  if (!auth.session.tenantId) throw new NotFoundError();
  await dependencies.tenantOidcConnectionRepository.deleteTenantOidcConnection(
    auth.session.tenantId,
  );
  await auditOidcConnectionChange(dependencies, {
    tenantId: auth.session.tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    change: "deleted",
    ipAddress: input.ipAddress,
  });
};
