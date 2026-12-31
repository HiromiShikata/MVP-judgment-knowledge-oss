import { NotFoundError } from "../entity/DomainError.js";
import type { AppDependencies } from "./adapter-interface/ports.js";
import { authenticate, requirePermission } from "./sessionAuth.js";
import { sessionView } from "./sessionCreate.js";
export const sessionTenantUpdate = async (
  dependencies: AppDependencies,
  token: string,
  tenantId: string,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenants");
  const tenant = await dependencies.tenantRepository.findTenantById(tenantId);
  if (!tenant) throw new NotFoundError();
  auth.session.tenantId = tenant.id;
  await dependencies.sessionRepository.saveSession(auth.session);
  return sessionView(dependencies, auth, tenant.id);
};
