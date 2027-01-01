import {
  BadRequestError,
  DomainError,
  NotFoundError,
} from "../../entity/DomainError.js";
import type { TenantOidcConnection } from "../../entity/TenantOidcConnection.js";
import type { AppDependencies } from "../adapter-interface/ports.js";
import { auditOidcConnectionChange } from "../audit/auditOidcConnectionChange.js";
import { authenticate, requirePermission } from "../sessionAuth.js";
import { parseAllowedOidcIssuer } from "./oidcUrl.js";
import { ssoCallbackUrl, toSsoConnectionView } from "./ssoConnectionView.js";

export const ssoConnectionSave = async (
  dependencies: AppDependencies,
  token: string,
  input: {
    issuer: string;
    clientId: string;
    clientSecret: string | null;
    enabled: boolean;
    ipAddress: string | null;
  },
) => {
  const auth = await authenticate(dependencies, token);
  requirePermission(auth, "manageTenantSettings");
  const tenantId = auth.session.tenantId;
  if (!tenantId) throw new NotFoundError();
  const issuer = parseAllowedOidcIssuer(input.issuer);
  const clientId = input.clientId.trim();
  if (issuer === null || clientId === "") throw new BadRequestError();
  const existing =
    await dependencies.tenantOidcConnectionRepository.findTenantOidcConnection(
      tenantId,
    );
  const newSecret = input.clientSecret ?? "";
  if (newSecret === "" && existing === null) throw new BadRequestError();
  if (dependencies.secretCipher === null)
    throw new DomainError("Service Unavailable", "unavailable");
  const encryptedClientSecret =
    newSecret === ""
      ? (existing?.encryptedClientSecret ?? "")
      : await dependencies.secretCipher.encrypt(newSecret);
  const connection: TenantOidcConnection = {
    tenantId,
    issuer,
    clientId,
    encryptedClientSecret,
    enabled: input.enabled,
  };
  await dependencies.tenantOidcConnectionRepository.saveTenantOidcConnection(
    connection,
  );
  await auditOidcConnectionChange(dependencies, {
    tenantId,
    actorUserId: auth.user.id,
    actorEmail: auth.user.email,
    change: "saved",
    ipAddress: input.ipAddress,
  });
  return toSsoConnectionView(
    connection,
    ssoCallbackUrl(dependencies.paidSaas.appBaseUrl),
  );
};
