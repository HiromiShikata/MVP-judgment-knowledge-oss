import { NotFoundError } from "../../entity/DomainError.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { authenticate, requirePermission } from "../sessionAuth.js";
import { ssoCallbackUrl, toSsoConnectionView } from "./ssoConnectionView.js";

export const ssoConnectionGet = async (
  dependencies: AppDependencies,
  token: string,
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  if (!auth.session.tenantId) throw new NotFoundError();
  const connection =
    await dependencies.tenantOidcConnectionRepository.findTenantOidcConnection(
      auth.session.tenantId,
    );
  return toSsoConnectionView(
    connection,
    ssoCallbackUrl(dependencies.paidSaas.appBaseUrl),
  );
};
